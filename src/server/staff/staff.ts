// Staff and their sign-ins. A link's or a sign-in's secret is handed out once
// and only its hash is kept, so the database alone signs nobody in.

import { createHash, randomBytes } from 'node:crypto'
import { and, asc, eq, gt, isNull } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { schema } from '#/server/db/database'
import {
  linkExpiresAt,
  linkStatus,
  normalEmail,
  sessionExpiresAt,
} from '#/domain/staff'
import type { Database } from '#/server/db/database'

export interface StaffMember {
  id: number
  email: string
}

/** Where a sign-in link leads, its secret included. */
export function signInPath(token: string): string {
  return `/sign-in?token=${encodeURIComponent(token)}`
}

const newSecret = (): string => randomBytes(32).toString('base64url')
const hashOf = (secret: string): string =>
  createHash('sha256').update(secret).digest('hex')

export class NotAnEmail extends Error {
  constructor(input: string) {
    super(`"${input}" is not an email address`)
  }
}

/**
 * Puts a person on the staff, or back on it, and makes them a one-time
 * sign-in link. A person already on the staff gets a fresh link.
 */
export async function addStaff(
  db: Database,
  input: { email: string; addedBy: number | null; now: Date },
): Promise<{ staff: StaffMember; token: string }> {
  const email = normalEmail(input.email)
  if (email === null) throw new NotAnEmail(input.email)
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.staff)
      .where(eq(schema.staff.email, email))
    let member: StaffMember
    if (existing === undefined) {
      const [added] = await tx
        .insert(schema.staff)
        .values({ email, addedAt: input.now, addedBy: input.addedBy })
        .returning({ id: schema.staff.id, email: schema.staff.email })
      if (added === undefined) throw new Error('the insert returns its row')
      member = added
    } else {
      if (existing.removedAt !== null) {
        await tx
          .update(schema.staff)
          .set({ removedAt: null, addedAt: input.now, addedBy: input.addedBy })
          .where(eq(schema.staff.id, existing.id))
      }
      member = { id: existing.id, email: existing.email }
    }
    const token = newSecret()
    await tx.insert(schema.signInLinks).values({
      tokenHash: hashOf(token),
      staffId: member.id,
      madeAt: input.now,
      expiresAt: linkExpiresAt(input.now),
    })
    return { staff: member, token }
  })
}

/**
 * Signs in the person a link was made for, if the link still works, and uses
 * it up. Returns the new sign-in's secret, or null when the link doesn't work.
 */
export async function redeemSignInLink(
  db: Database,
  token: string,
  now: Date,
): Promise<{ session: string; expiresAt: Date } | null> {
  return db.transaction(async (tx) => {
    const [link] = await tx
      .select({
        staffId: schema.signInLinks.staffId,
        expiresAt: schema.signInLinks.expiresAt,
        usedAt: schema.signInLinks.usedAt,
        staffRemovedAt: schema.staff.removedAt,
      })
      .from(schema.signInLinks)
      .innerJoin(schema.staff, eq(schema.staff.id, schema.signInLinks.staffId))
      .where(eq(schema.signInLinks.tokenHash, hashOf(token)))
    if (link === undefined || linkStatus(link, now) !== 'works') return null
    // Only one use wins, even if two arrive at once.
    const used = await tx
      .update(schema.signInLinks)
      .set({ usedAt: now })
      .where(
        and(
          eq(schema.signInLinks.tokenHash, hashOf(token)),
          isNull(schema.signInLinks.usedAt),
        ),
      )
      .returning({ staffId: schema.signInLinks.staffId })
    if (used.length === 0) return null
    const session = newSecret()
    const expiresAt = sessionExpiresAt(now)
    await tx.insert(schema.sessions).values({
      tokenHash: hashOf(session),
      staffId: link.staffId,
      signedInAt: now,
      expiresAt,
    })
    return { session, expiresAt }
  })
}

/** Who a sign-in's secret belongs to, while it lasts and they are on the staff. */
export async function staffForSession(
  db: Database,
  session: string,
  now: Date,
): Promise<StaffMember | null> {
  const [member] = await db
    .select({ id: schema.staff.id, email: schema.staff.email })
    .from(schema.sessions)
    .innerJoin(schema.staff, eq(schema.staff.id, schema.sessions.staffId))
    .where(
      and(
        eq(schema.sessions.tokenHash, hashOf(session)),
        gt(schema.sessions.expiresAt, now),
        isNull(schema.staff.removedAt),
      ),
    )
  return member ?? null
}

/** Ends one sign-in. */
export async function signOut(db: Database, session: string): Promise<void> {
  await db
    .delete(schema.sessions)
    .where(eq(schema.sessions.tokenHash, hashOf(session)))
}

/** Takes a person off the staff: they are signed out everywhere, and no link of theirs works. */
export async function removeStaff(
  db: Database,
  id: number,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(schema.staff)
      .set({ removedAt: now })
      .where(and(eq(schema.staff.id, id), isNull(schema.staff.removedAt)))
    await tx.delete(schema.sessions).where(eq(schema.sessions.staffId, id))
    await tx
      .delete(schema.signInLinks)
      .where(eq(schema.signInLinks.staffId, id))
  })
}

export interface StaffListing {
  id: number
  email: string
  addedAt: Date
  /** Who added them; null when the `add-staff` command did. */
  addedBy: string | null
}

/** Everyone on the staff, in the order they were added. */
export async function listStaff(db: Database): Promise<Array<StaffListing>> {
  const adder = alias(schema.staff, 'adder')
  return db
    .select({
      id: schema.staff.id,
      email: schema.staff.email,
      addedAt: schema.staff.addedAt,
      addedBy: adder.email,
    })
    .from(schema.staff)
    .leftJoin(adder, eq(adder.id, schema.staff.addedBy))
    .where(isNull(schema.staff.removedAt))
    .orderBy(asc(schema.staff.addedAt), asc(schema.staff.id))
}
