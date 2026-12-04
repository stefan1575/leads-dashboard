// The only server functions outside the staff guard: signing in with a one-time link, and signing out.
// Lint lets server functions skip the guard in this file alone.
import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { forgetSession, keepSession, sessionCookie } from '../guard.ts'
import { stringField } from './input.ts'
import { signInWithLink, signOut as endSession } from '../session.ts'

/** Spends a one-time link's token and keeps the session it makes. False when the link no longer works. */
export const signIn = createServerFn({ method: 'POST' })
  .validator((data: unknown) => ({ token: stringField(data, 'token') }))
  .handler(async ({ data }): Promise<boolean> => {
    const tokens = await signInWithLink(data.token)
    if (!tokens) return false
    keepSession(tokens)
    return true
  })

export const signOut = createServerFn({ method: 'POST' }).handler(
  async (): Promise<void> => {
    const accessToken = getCookie(sessionCookie)
    forgetSession()
    if (accessToken) await endSession(accessToken)
  },
)
