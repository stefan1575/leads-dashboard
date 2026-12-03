import { Link } from '@tanstack/react-router'
import { appName } from '#/app-name'
import type { ReactNode } from 'react'

const pages = [{ to: '/deliveries', label: 'Deliveries' }] as const

/** Every screen: a header across the top, a sidebar of pages, and the page. */
export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-neutral-50 text-neutral-900">
      <header className="flex h-14 items-center border-b border-neutral-200 bg-white px-6">
        <Link to="/" className="text-base font-semibold">
          {appName}
        </Link>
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
