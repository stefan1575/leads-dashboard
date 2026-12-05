import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useAction } from './action.ts'

const pages = [
  { to: '/deliveries', label: 'Deliveries' },
  { to: '/staff', label: 'Staff' },
] as const

/** Every page's frame: a header with who is signed in, and a sidebar of the pages. */
export function Layout({
  staff,
  onSignOut,
  children,
}: {
  staff: { email: string; agencyName: string }
  onSignOut: () => Promise<void>
  children: ReactNode
}) {
  const signingOut = useAction(onSignOut, () => undefined)
  return (
    <div className="flex min-h-screen flex-col bg-neutral-50 text-neutral-900">
      <header className="flex h-14 items-center gap-4 border-b border-neutral-200 bg-white px-6">
        <span className="font-semibold">Leads Dashboard</span>
        <span className="text-sm text-neutral-500">{staff.agencyName}</span>
        <span className="ml-auto text-sm text-neutral-600">{staff.email}</span>
        {signingOut.failed && (
          <span role="alert" className="text-sm text-red-700">
            Couldn’t sign you out. Try again.
          </span>
        )}
        <button
          type="button"
          disabled={signingOut.pending}
          className="rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 disabled:opacity-50"
          onClick={() => {
            signingOut.start()
          }}
        >
          Sign out
        </button>
      </header>
      <div className="flex flex-1">
        <nav className="w-52 shrink-0 border-r border-neutral-200 bg-white p-3 text-sm">
          {pages.map((page) => (
            <Link
              key={page.to}
              to={page.to}
              className="block rounded px-3 py-2 text-neutral-700 hover:bg-neutral-100"
              activeProps={{ className: 'bg-neutral-100 font-medium' }}
            >
              {page.label}
            </Link>
          ))}
        </nav>
        <main className="min-w-0 flex-1 p-6">{children}</main>
      </div>
    </div>
  )
}
