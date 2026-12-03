// Staff and their sign-ins, on the database, with the clock passed in.

import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { beforeAll, describe, expect, test } from 'vitest'

import {
  DatabaseInUse,
  closeDatabase,
  openDatabase,
  schema,
} from '#/server/db/database'
import {
  addStaff,
  listStaff,
  redeemSignInLink,
  removeStaff,
  staffForSession,
} from '#/server/staff/staff'
import type { Database } from '#/server/db/database'

let migrated: Database
beforeAll(async () => {
  migrated = await openDatabase('memory')
}, 30_000)

async function freshDatabase(): Promise<Database> {
  const client = await migrated.$client.clone()
  if (!(client instanceof PGlite)) throw new Error('a copy of PGlite is PGlite')
  return drizzle({ client, schema })
}

const at = (iso: string): Date => new Date(iso)
const madeAt = at('2026-03-01T09:00:00Z')

describe('a one-time sign-in link', () => {
  test('signs its person in once, and not again', async () => {
    const db = await freshDatabase()
    const { staff, token } = await addStaff(db, {
      email: 'Jo@Example.test',
      addedBy: null,
      now: madeAt,
    })
    const first = await redeemSignInLink(db, token, at('2026-03-01T10:00Z'))
    expect(first).not.toBeNull()
    expect(
      await staffForSession(db, first?.session ?? '', at('2026-03-01T10:01Z')),
    ).toEqual({ id: staff.id, email: 'jo@example.test' })
    expect(
      await redeemSignInLink(db, token, at('2026-03-01T10:02Z')),
    ).toBeNull()
  })

  test("doesn't work after it expires", async () => {
    const db = await freshDatabase()
    const { token } = await addStaff(db, {
      email: 'jo@example.test',
      addedBy: null,
      now: madeAt,
    })
    expect(
      await redeemSignInLink(db, token, at('2026-03-02T09:00Z')),
    ).toBeNull()
  })

  test("a made-up link doesn't work", async () => {
    const db = await freshDatabase()
    expect(await redeemSignInLink(db, 'made-up', madeAt)).toBeNull()
  })
})

describe('removing a person', () => {
  test('signs them out everywhere, and no link of theirs works', async () => {
    const db = await freshDatabase()
    const { staff, token } = await addStaff(db, {
      email: 'jo@example.test',
      addedBy: null,
      now: madeAt,
    })
    const signedIn = await redeemSignInLink(db, token, madeAt)
    const elsewhere = await redeemSignInLink(
      db,
      (
        await addStaff(db, {
          email: 'jo@example.test',
          addedBy: null,
          now: madeAt,
        })
      ).token,
      madeAt,
    )
    const unused = (
      await addStaff(db, {
        email: 'jo@example.test',
        addedBy: null,
        now: madeAt,
      })
    ).token

    const later = at('2026-03-01T12:00Z')
    await removeStaff(db, staff.id, later)

    expect(await staffForSession(db, signedIn?.session ?? '', later)).toBeNull()
    expect(
      await staffForSession(db, elsewhere?.session ?? '', later),
    ).toBeNull()
    expect(await redeemSignInLink(db, unused, later)).toBeNull()
    expect(await listStaff(db)).toEqual([])
  })

  test('a person put back on the staff signs in only with a link made after', async () => {
    const db = await freshDatabase()
    const before = await addStaff(db, {
      email: 'jo@example.test',
      addedBy: null,
      now: madeAt,
    })
    const later = at('2026-03-01T12:00Z')
    await removeStaff(db, before.staff.id, later)
    const after = await addStaff(db, {
      email: 'jo@example.test',
      addedBy: null,
      now: later,
    })

    expect(await redeemSignInLink(db, before.token, later)).toBeNull()
    expect(await redeemSignInLink(db, after.token, later)).not.toBeNull()
  })

  test('staff list who added whom', async () => {
    const db = await freshDatabase()
    const { staff: first } = await addStaff(db, {
      email: 'first@example.test',
      addedBy: null,
      now: madeAt,
    })
    await addStaff(db, {
      email: 'second@example.test',
      addedBy: first.id,
      now: at('2026-03-01T10:00Z'),
    })
    expect(
      (await listStaff(db)).map(({ email, addedBy }) => ({ email, addedBy })),
    ).toEqual([
      { email: 'first@example.test', addedBy: null },
      { email: 'second@example.test', addedBy: 'first@example.test' },
    ])
  })
})

describe('the database folder', () => {
  test('is refused while another running process holds it, and taken over from one that has gone', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'staff-db-')), 'data')
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'])
    try {
      writeFileSync(`${dir}.lock`, String(other.pid))
      await expect(openDatabase(dir)).rejects.toThrow(DatabaseInUse)
    } finally {
      other.kill()
      await new Promise((resolve) => other.once('exit', resolve))
    }
    const db = await openDatabase(dir)
    expect(readFileSync(`${dir}.lock`, 'utf8')).toBe(String(process.pid))
    await closeDatabase(db)
    expect(existsSync(`${dir}.lock`)).toBe(false)
  }, 30_000)
})
