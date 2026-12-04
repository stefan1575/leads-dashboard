// The one guard every server function goes through: it requires a signed-in staff member of an agency,
// and gives the function a database client acting as them, so row level security shows only their agency.
// Anyone else is sent to the sign-in page.
import { createMiddleware } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { redirect } from '@tanstack/react-router'
import { userDb } from './db.ts'

/** The cookie that carries the signed-in user's Supabase access token. */
export const sessionCookie = 'sb-access-token'

function toSignIn(): never {
  redirect({ to: '/sign-in', throw: true })
  throw new Error('redirect did not throw')
}

export const staffOnly = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const token = getCookie(sessionCookie)
    const db = token ? userDb(token) : null
    const agencyId = db && (await db.rpc('my_agency_id')).data
    if (!db || !agencyId) return toSignIn()
    return next({ context: { db, agencyId } })
  },
)
