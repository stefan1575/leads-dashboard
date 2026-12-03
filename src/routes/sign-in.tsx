import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { appName } from '#/app-name'
import { getApp } from '#/server/app'
import { keepSession } from '#/server/staff/session'
import { redeemSignInLink } from '#/server/staff/staff'

// Outside the staff guard. Opening a link only shows a button: a link is used
// up by the person pressing it, not by whatever opens it to preview it.
export const Route = createFileRoute('/sign-in')({
  validateSearch: z.object({
    token: z.string().optional(),
    failed: z.literal(true).optional(),
  }),
  server: {
    handlers: {
      POST: async ({ request }) => {
        const form = await request.formData()
        const token = form.get('token')
        const { db } = await getApp()
        const signedIn =
          typeof token === 'string'
            ? await redeemSignInLink(db, token, new Date())
            : null
        if (signedIn === null)
          return new Response(null, {
            status: 303,
            headers: { Location: '/sign-in?failed=true' },
          })
        keepSession(signedIn.session, signedIn.expiresAt)
        return new Response(null, { status: 303, headers: { Location: '/' } })
      },
    },
  },
  component: SignIn,
})

function SignIn() {
  const { token, failed } = Route.useSearch()
  return (
    <div className="flex min-h-screen items-center justify-center p-8">
      <div className="w-full max-w-sm space-y-4 rounded border border-neutral-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Sign in to {appName}</h1>
        {failed === true ? (
          <p
            role="alert"
            className="rounded bg-red-50 p-3 text-sm text-red-800"
          >
            That link doesn&apos;t work. It has been used, has expired, or its
            person is no longer on the staff.
          </p>
        ) : null}
        {token === undefined ? (
          <p className="text-sm text-neutral-600">
            Only the agency&apos;s staff can get in. Ask a staff member for a
            one-time sign-in link.
          </p>
        ) : (
          <form method="post" action="/sign-in" className="space-y-4">
            <p className="text-sm text-neutral-600">
              This one-time link signs you in once.
            </p>
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="w-full rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700"
            >
              Sign in
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
