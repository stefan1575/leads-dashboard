import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { ClientSummary } from '../domain/client.ts'
import { useAction } from './action.ts'
import { Switcher } from './switcher.tsx'

const agencyPages = [
  { to: '/', label: 'Dashboard' },
  { to: '/clients', label: 'Clients' },
  { to: '/call-tracker', label: 'Call tracker' },
  { to: '/unassigned', label: 'Unassigned' },
  { to: '/deliveries', label: 'Deliveries' },
  { to: '/global', label: 'Global' },
  { to: '/staff', label: 'Staff' },
] as const

const clientPages = [
  { to: '/clients/$clientId', label: 'Leads' },
  { to: '/clients/$clientId/overview', label: 'Overview' },
  { to: '/clients/$clientId/activity', label: 'Activity' },
  { to: '/clients/$clientId/setup', label: 'Setup' },
] as const

const linkClass =
  'block rounded px-3 py-2 text-neutral-700 hover:bg-neutral-100'
const activeLink = { className: 'bg-neutral-100 font-medium' }

/**
 * Every page's frame: a header with the switcher and who is signed in, and a sidebar that follows the
 * switcher: the agency's pages, or the picked client's.
 */
export function Layout({
  staff,
  clients,
  clientId,
  healthFailing,
  onSignOut,
  children,
}: {
  staff: { email: string; agencyName: string }
  clients: ClientSummary[]
  /** The client whose pages are open, or undefined on the agency's side. */
  clientId: string | undefined
  /** Whether a part on Health is failing: Health in the menu is marked red on every page while it is. */
  healthFailing: boolean
  onSignOut: () => Promise<void>
  children: ReactNode
}) {
  const signingOut = useAction(onSignOut, () => undefined)
  const current =
    clientId === undefined
      ? null
      : (clients.find((client) => client.id === clientId) ?? null)
  return (
    <div className="flex min-h-screen flex-col bg-neutral-50 text-neutral-900">
      <header className="flex h-14 items-center gap-4 border-b border-neutral-200 bg-white px-6">
        <span className="font-semibold">Leads Dashboard</span>
        <span className="text-sm text-neutral-500">{staff.agencyName}</span>
        <Switcher clients={clients} current={current} />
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
        <nav
          aria-label={current ? current.name : 'Agency'}
          className="w-52 shrink-0 border-r border-neutral-200 bg-white p-3 text-sm"
        >
          {clientId === undefined ? (
            agencyPages.map((page) => (
              <Link
                key={page.to}
                to={page.to}
                className={linkClass}
                activeProps={activeLink}
                activeOptions={{ exact: page.to === '/' }}
              >
                {page.label}
              </Link>
            ))
          ) : (
            <>
              <p className="truncate px-3 pt-1 pb-2 text-xs font-medium tracking-wide text-neutral-500 uppercase">
                {current?.name ?? 'Client'}
              </p>
              {clientPages.map((page) => (
                <Link
                  key={page.to}
                  to={page.to}
                  params={{ clientId }}
                  className={linkClass}
                  activeProps={activeLink}
                  activeOptions={{ exact: true, includeSearch: false }}
                >
                  {page.label}
                </Link>
              ))}
            </>
          )}
          <Link
            to="/health"
            className={`${linkClass} mt-2 flex items-center gap-2 border-t border-neutral-100`}
            activeProps={activeLink}
          >
            Health
            {healthFailing && (
              <span
                role="img"
                aria-label="Something is failing"
                className="h-2 w-2 rounded-full bg-red-600"
              />
            )}
          </Link>
        </nav>
        <main className="min-w-0 flex-1 p-6">{children}</main>
      </div>
    </div>
  )
}
