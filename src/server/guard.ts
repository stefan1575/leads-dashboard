// The one guard every server function and staff route goes through: it requires a signed-in staff member
// of an agency, and gives the function a database client acting as them, so row level security shows only
// their agency. Anyone else is sent to the sign-in page, or answered 401 by a route. Lint fails a server
// function or route that doesn't start with it.
import { createMiddleware, createServerOnlyFn } from '@tanstack/react-start'
import {
  deleteCookie,
  getCookie,
  getRequestProtocol,
  setCookie,
} from '@tanstack/react-start/server'
import { redirect } from '@tanstack/react-router'
import { staffSession } from './session.ts'
import type { StaffSession, Tokens } from './session.ts'

/** The cookie that carries the signed-in user's Supabase access token. */
export const sessionCookie = 'sb-access-token'
/** The cookie that carries the refresh token that renews it. */
export const refreshCookie = 'sb-refresh-token'

/** How long a browser keeps a session it doesn't use. */
const keptFor = 60 * 60 * 24 * 30

/** Keeps a session in the browser, where only the server can read it. */
export const keepSession = createServerOnlyFn((tokens: Tokens): void => {
  const options = {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: getRequestProtocol() === 'https',
    maxAge: keptFor,
  } as const
  setCookie(sessionCookie, tokens.accessToken, options)
  setCookie(refreshCookie, tokens.refreshToken, options)
})

export const forgetSession = createServerOnlyFn((): void => {
  deleteCookie(sessionCookie, { path: '/' })
  deleteCookie(refreshCookie, { path: '/' })
})

function toSignIn(): never {
  redirect({ to: '/sign-in', throw: true })
  throw new Error('redirect did not throw')
}

/** The signed-in staff member the request's cookies carry, keeping renewed tokens; null for anyone else. */
async function signedInStaff(): Promise<StaffSession | null> {
  const session = await staffSession({
    accessToken: getCookie(sessionCookie),
    refreshToken: getCookie(refreshCookie),
  })
  if (!session) {
    forgetSession()
    return null
  }
  if (session.renewed) keepSession(session.renewed)
  return session
}

export const staffOnly = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const session = await signedInStaff()
    if (!session) return toSignIn()
    return next({
      context: {
        db: session.db,
        staff: session.staff,
        agencyId: session.staff.agencyId,
      },
    })
  },
)

/**
 * The same guard for a server route that serves staff, such as a recording: anyone else is answered 401,
 * since what asks is a media element, not a page that could follow a redirect.
 */
export const staffRequest = createMiddleware({ type: 'request' }).server(
  async ({ next }) => {
    const session = await signedInStaff()
    if (!session) return new Response(null, { status: 401 })
    return next({
      context: {
        db: session.db,
        staff: session.staff,
        agencyId: session.staff.agencyId,
      },
    })
  },
)
