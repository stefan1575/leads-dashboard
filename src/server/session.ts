// A staff member's session: signing in with a one-time link, and finding who a session's tokens belong to.
// No passwords: a link's token is spent by Supabase Auth the first time it signs someone in.
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../database.types.ts'
import type { Db } from '../lib/db.ts'
import { userDb } from './db.ts'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

/** The tokens a signed-in browser keeps. */
export interface Tokens {
  accessToken: string
  refreshToken: string
}

/** The signed-in staff member. */
export interface Staff {
  userId: string
  email: string
  agencyId: string
  agencyName: string
}

export interface StaffSession {
  /** A client acting as the staff member, so row level security shows only their agency. */
  db: Db
  staff: Staff
  /** Set when the access token had expired and was renewed: the browser keeps these from now on. */
  renewed: Tokens | null
}

/** The page a one-time link opens. */
export const signInPath = '/sign-in'

/** The link that signs a person in with this token, on the app at `app`. */
export function signInLink(app: string, token: string): string {
  const url = new URL(signInPath, app)
  url.searchParams.set('token', token)
  return url.toString()
}

function anonymousDb(): Db {
  return createClient<Database>(
    required('SUPABASE_URL'),
    required('SUPABASE_PUBLISHABLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}

/** Spends a one-time link's token. Null when it was already used, has expired or was never made. */
export async function signInWithLink(token: string): Promise<Tokens | null> {
  if (!token) return null
  const { data, error } = await anonymousDb().auth.verifyOtp({
    token_hash: token,
    type: 'magiclink',
  })
  if (error || !data.session) return null
  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  }
}

async function asStaff(accessToken: string): Promise<Staff | null | 'expired'> {
  const { data, error } = await userDb(accessToken).rpc('me').maybeSingle()
  // PostgREST refuses an expired or otherwise bad token; a renewed one may still pass.
  if (error) return 'expired'
  if (!data) return null
  return {
    userId: data.user_id,
    email: data.email,
    agencyId: data.agency_id,
    agencyName: data.agency_name,
  }
}

/**
 * The staff member these tokens belong to, renewing an expired access token with the refresh token.
 * Null for anyone who isn't staff of an agency now: signed out, never signed in, or removed.
 */
export async function staffSession(tokens: {
  accessToken: string | undefined
  refreshToken: string | undefined
}): Promise<StaffSession | null> {
  if (tokens.accessToken) {
    const staff = await asStaff(tokens.accessToken)
    if (staff === null) return null
    if (staff !== 'expired')
      return { db: userDb(tokens.accessToken), staff, renewed: null }
  }
  if (!tokens.refreshToken) return null
  const { data, error } = await anonymousDb().auth.refreshSession({
    refresh_token: tokens.refreshToken,
  })
  if (error || !data.session) return null
  const renewed = {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  }
  const staff = await asStaff(renewed.accessToken)
  if (staff === null || staff === 'expired') return null
  return { db: userDb(renewed.accessToken), staff, renewed }
}

/** Ends this session at Supabase Auth, so its refresh token no longer works. */
export async function signOut(accessToken: string): Promise<void> {
  await anonymousDb().auth.admin.signOut(accessToken, 'local')
}
