// The one guard every server function goes through: it requires a signed-in staff member of an agency,
// and gives the function a database client acting as them, so row level security shows only their agency.
// Anyone else is sent to the sign-in page. Lint fails a server function that doesn't start with it.
import { createMiddleware, createServerOnlyFn } from '@tanstack/react-start'
import {
  deleteCookie,
  getCookie,
  getRequestProtocol,
  setCookie,
} from '@tanstack/react-start/server'
import { redirect } from '@tanstack/react-router'
import { staffSession } from './session.ts'
import type { Tokens } from './session.ts'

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

export const staffOnly = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const session = await staffSession({
      accessToken: getCookie(sessionCookie),
      refreshToken: getCookie(refreshCookie),
    })
    if (!session) {
      forgetSession()
      return toSignIn()
    }
    if (session.renewed) keepSession(session.renewed)
    return next({
      context: {
        db: session.db,
        staff: session.staff,
        agencyId: session.staff.agencyId,
      },
    })
  },
)
