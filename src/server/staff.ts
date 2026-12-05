// Adding and removing an agency's staff. This is add-staff, one of the three things that use the secret
// key, and it acts only on the one agency it is given. Nothing is emailed: adding a person makes a
// one-time sign-in link with Supabase Auth's admin API, for the staff member to hand over.
import type { Db } from '../lib/db.ts'
import { signInLink } from './session.ts'

/** Why a person can't be added or removed, said to the staff member who tried. */
export class StaffRefused extends Error {}

export interface AddedStaff {
  userId: string
  email: string
  /** The one-time link that signs them in. */
  link: string
}

/** The one form an email is kept in. */
export function normalEmail(email: string): string {
  return email.trim().toLowerCase()
}

const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Makes `email` staff of the agency, or keeps them if they already are, and returns a new one-time link
 * for them, which replaces any link they had. Refuses a person who is staff of another agency.
 */
export async function addStaff(
  admin: Db,
  agencyId: string,
  givenEmail: string,
  app: string,
): Promise<AddedStaff> {
  const email = normalEmail(givenEmail)
  if (!emailShape.test(email))
    throw new StaffRefused(`“${givenEmail}” is not an email address.`)

  const userId = await userFor(admin, email)

  // Insert-or-keep, then read back: two invitations at once both land on one row, and whichever agency
  // got there first is the one this person belongs to.
  const added = await admin
    .from('staff')
    .upsert(
      { user_id: userId, agency_id: agencyId },
      { onConflict: 'user_id', ignoreDuplicates: true },
    )
  if (added.error) throw new Error(added.error.message)
  const staff = await admin
    .from('staff')
    .select('agency_id')
    .eq('user_id', userId)
    .single()
  if (staff.error) throw new Error(staff.error.message)
  if (staff.data.agency_id !== agencyId)
    throw new StaffRefused(`${email} is staff of another agency.`)

  const generated = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  })
  if (generated.error) throw new Error(generated.error.message)
  return {
    userId,
    email,
    link: signInLink(app, generated.data.properties.hashed_token),
  }
}

/**
 * The user with this email, made if there is none. Two invitations at once may both find nobody and
 * both try to make them: the one that loses reads back the user the other made.
 */
async function userFor(admin: Db, email: string): Promise<string> {
  const existing = async (): Promise<string | null> => {
    const found = await admin.rpc('user_id_by_email', { email })
    if (found.error) throw new Error(found.error.message)
    return found.data
  }
  const before = await existing()
  if (before) return before
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  })
  if (!created.error) return created.data.user.id
  const after = await existing()
  if (after) return after
  throw new Error(created.error.message)
}

/**
 * Removes a person from the agency's staff. Their user is deleted with every session they have, so
 * they are signed out everywhere, and no link made for them works again.
 */
export async function removeStaff(
  admin: Db,
  agencyId: string,
  userId: string,
): Promise<void> {
  const staff = await admin
    .from('staff')
    .select('agency_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (staff.error) throw new Error(staff.error.message)
  if (staff.data?.agency_id !== agencyId)
    throw new StaffRefused('That person is not staff of this agency.')
  const deleted = await admin.auth.admin.deleteUser(userId)
  if (deleted.error) throw new Error(deleted.error.message)
}
