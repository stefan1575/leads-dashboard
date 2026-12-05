import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { signIn } from '../server/functions/session.ts'
import { useAction } from '../ui/action.ts'
import { useHydrated } from '../ui/hydrated.ts'

export const Route = createFileRoute('/sign-in')({
  validateSearch: (search: Record<string, unknown>): { token?: string } =>
    typeof search['token'] === 'string' ? { token: search['token'] } : {},
  component: SignIn,
})

function SignIn() {
  const { token } = Route.useSearch()
  const router = useRouter()
  const hydrated = useHydrated()
  const [refused, setRefused] = useState(false)
  const signingIn = useAction(
    (token: string) => signIn({ data: { token } }),
    async (signedIn) => {
      if (!signedIn) {
        setRefused(true)
        return
      }
      await router.navigate({ to: '/', search: {} })
    },
  )

  return (
    <main className="mx-auto mt-24 max-w-md px-6 text-neutral-900">
      <h1 className="text-xl font-semibold">Sign in</h1>
      {!token ? (
        <p className="mt-3 text-neutral-600">
          Only an agency’s staff can get in. Staff sign in with a one-time link
          that another staff member makes for them.
        </p>
      ) : refused ? (
        <p role="alert" className="mt-3 text-red-700">
          This link has been used or has expired. Ask a staff member to make you
          a new one.
        </p>
      ) : (
        <>
          <p className="mt-3 text-neutral-600">
            This one-time link signs you in to Leads Dashboard. Once used, it
            won’t work again.
          </p>
          <button
            type="button"
            disabled={!hydrated || signingIn.pending}
            className="mt-6 rounded bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50"
            onClick={() => {
              signingIn.start(token)
            }}
          >
            Sign in
          </button>
          {signingIn.failed && (
            <p role="alert" className="mt-3 text-red-700">
              Couldn’t reach Leads Dashboard to sign you in. Your link still
              works: try again.
            </p>
          )}
        </>
      )}
    </main>
  )
}
