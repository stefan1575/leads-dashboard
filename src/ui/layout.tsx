import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

/** Every page's frame: a header, and a sidebar of the pages. */
export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-neutral-50 text-neutral-900">
      <header className="flex h-14 items-center border-b border-neutral-200 bg-white px-6">
        <span className="font-semibold">Leads Dashboard</span>
      </header>
      <div className="flex flex-1">
        <nav className="w-52 shrink-0 border-r border-neutral-200 bg-white p-3 text-sm">
          <Link
            to="/deliveries"
            className="block rounded px-3 py-2 text-neutral-700 hover:bg-neutral-100"
            activeProps={{ className: 'bg-neutral-100 font-medium' }}
          >
            Deliveries
          </Link>
        </nav>
        <main className="min-w-0 flex-1 p-6">{children}</main>
      </div>
    </div>
  )
}
