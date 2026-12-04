import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../src/database.types.ts'
import type { Db } from '../../src/lib/db.ts'

function required(name: string): string {
  const value = process.env[name]
  if (!value)
    throw new Error(
      `${name} is not set: run tests through node scripts/check.ts or node scripts/test-file.ts`,
    )
  return value
}

export interface TestUser {
  email: string
  password: string
  db: Db
}

/** A new user that only this test knows, signed in through the publishable key so row level security applies. */
export async function newUser(): Promise<TestUser> {
  const url = required('SUPABASE_URL')
  const email = `${randomUUID()}@test.local`
  const password = randomUUID()
  const admin = createClient<Database>(url, required('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false },
  })
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (created.error) throw new Error(created.error.message)
  const db = createClient<Database>(url, required('SUPABASE_PUBLISHABLE_KEY'), {
    auth: { persistSession: false },
  })
  const signedIn = await db.auth.signInWithPassword({ email, password })
  if (signedIn.error) throw new Error(signedIn.error.message)
  return { email, password, db }
}
