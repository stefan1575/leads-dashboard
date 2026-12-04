import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/sign-in')({ component: SignIn })

function SignIn() {
  return (
    <main className="mx-auto mt-24 max-w-md px-6 text-neutral-900">
      <h1 className="text-xl font-semibold">Sign in</h1>
      <p className="mt-3 text-neutral-600">
        Only an agency’s staff can get in. Staff sign in with a one-time link
        that another staff member makes for them.
      </p>
    </main>
  )
}
