import { Link } from '@tanstack/react-router'
import { appName } from '#/app-name'
import { signOutHere } from '#/server/functions/staff'
import type { ReactNode } from 'react'

const pages = [
  { to: '/deliveries', label: 'Deliveries' },
  { to: '/staff', label: 'Staff' },
] as const

/**
 * Every screen: a header across the top, a sidebar of pages, and the page.
 * Signed out, only the page: the sign-in page.
 */
export function Layout({
  staff,
  children,
}: {
  staff: { email: string } | null
  children: ReactNode
}) {
  if (staff === null)
    return (
      <div className="min-h-screen bg-neutral-50 text-neutral-900">
        {children}
      </div>
    )
  return (
    <div className="flex min-h-screen flex-col bg-neutral-50 text-neutral-900">
      <header className="flex h-14 items-center justify-between border-b border-neutral-200 bg-white px-6">
        <Link to="/" className="text-base font-semibold">
          {appName}
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-neutral-600">{staff.email}</span>
          <button
            type="button"
            className="rounded px-2 py-1 text-neutral-700 hover:bg-neutral-100"
            onClick={() => {
              void signOutHere().then(() => {
                window.location.assign('/sign-in')
              })
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <div className="flex flex-1">
        <nav
          aria-label="Pages"
          className="w-52 shrink-0 border-r border-neutral-200 bg-white p-3"
        >
          <ul className="space-y-1">
            {pages.map((page) => (
              <li key={page.to}>
                <Link
                  to={page.to}
                  className="block rounded px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100"
                  activeProps={{
                    className: 'bg-neutral-100 font-medium text-neutral-900',
                  }}
                >
                  {page.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <main className="min-w-0 flex-1 p-8">{children}</main>
      </div>
    </div>
  )
}
