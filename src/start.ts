// What runs before every request: the one guard that lets only signed-in staff
// through. Only the sign-in page and the call tracker's webhook are outside
// it; the webhook checks the call tracker's signature instead.

import { redirect } from '@tanstack/react-router'
import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from '@tanstack/react-start'

import { webhookPath } from '#/server/intake/webhook'
import { currentStaff } from '#/server/staff/session'

export const signInPage = '/sign-in'
const outsideTheGuard = new Set([signInPage, webhookPath])

// Server functions and signing in take requests from the app's own pages only.
const csrf = createCsrfMiddleware({
  filter: ({ handlerType, pathname, request }) =>
    handlerType === 'serverFn' ||
    (pathname === signInPage && request.method === 'POST'),
})

const staffOnly = createMiddleware({ type: 'request' }).server(
  async ({ pathname, next }) => {
    if (outsideTheGuard.has(pathname)) return next()
    if ((await currentStaff()) === null)
      throw redirect({ to: signInPage, reloadDocument: true })
    return next()
  },
)

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, staffOnly],
}))
