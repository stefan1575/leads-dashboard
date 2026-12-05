// The app's database clients. Only the webhook, the scheduled read and add-staff use the secret key.
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../database.types.ts'
import type { Db } from '../lib/db.ts'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

/** A client that passes row level security. Give it only to code that acts on one agency it was given. */
export function secretDb(): Db {
  return createClient<Database>(
    required('SUPABASE_URL'),
    required('SUPABASE_SECRET_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}

/** A client acting as the user whose access token this is, so row level security applies. */
export function userDb(accessToken: string): Db {
  return createClient<Database>(
    required('SUPABASE_URL'),
    required('SUPABASE_PUBLISHABLE_KEY'),
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { authorization: `Bearer ${accessToken}` } },
    },
  )
}

/** bytea goes over the data API as `\x` and hex. */
export function toBytea(bytes: Uint8Array): string {
  return `\\x${Buffer.from(bytes).toString('hex')}`
}

export function fromBytea(value: string): Uint8Array {
  if (!value.startsWith('\\x')) throw new Error('not a bytea value')
  return new Uint8Array(Buffer.from(value.slice(2), 'hex'))
}

/** How many rows one ask returns: the data API's `max_rows`, which cuts a longer list off without saying so. */
export const rowsPerAsk = 1000

/**
 * Every row of a list, asked for a thousand at a time. `ask` must order the rows completely, so no row
 * moves between pages. Lint refuses an awaited list read that isn't bounded, so lists come through here.
 */
export async function everyRow<T>(
  ask: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += rowsPerAsk) {
    const { data, error } = await ask(from, from + rowsPerAsk - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if ((data ?? []).length < rowsPerAsk) return rows
  }
}
