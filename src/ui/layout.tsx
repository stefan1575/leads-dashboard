import { Link } from '@tanstack/react-router'
import { appName } from '#/app-name'
import { signOutHere } from '#/server/functions/staff'
import { Switcher } from '#/ui/switcher'
import type { SwitcherClient } from '#/domain/client'
import type { ReactNode } from 'react'

/** The agency's pages, in the sidebar when Agency is picked. */
const agencyPages = [
  { to: '/', label: 'Dashboard' },
  { to: '/clients', label: 'Clients' },
  { to: '/call-tracker', label: 'Call tracker' },
  { to: '/unassigned', label: 'Unassigned' },
  { to: '/deliveries', label: 'Deliveries' },
  { to: '/global', label: 'Global' },
  { to: '/staff', label: 'Staff' },
  { to: '/health', label: 'Health' },
] as const

/** A client's pages, in the sidebar when that client is picked. */
const clientPages = [
  { to: '/client/$clientId', label: 'Leads' },
  { to: '/client/$clientId/activity', label: 'Activity' },
  { to: '/client/$clientId/overview', label: 'Overview' },
  { to: '/client/$clientId/setup', label: 'Setup' },
] as const

/** Health's red mark, shown in every menu while some part is failing. */
function FailingMark() {
  return (
    <span
      role="img"
      aria-label="Something is failing"
      title="Something is failing"
      className="ml-2 inline-block h-2 w-2 rounded-full bg-red-600 align-middle"
    />
  )
}

const pageLink =
  'block rounded px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100'
const activePage = {
  className: 'bg-neutral-100 font-medium text-neutral-900',
}

/**
 * Every screen: a header with the switcher, a sidebar of the pages of what the
 * switcher picked (Agency or one client), and the page. Signed out, only the
 * page: the sign-in page.
 */
export function Layout({
  staff,
  clients,
  clientId,
  healthFailing,
  children,
}: {
  staff: { email: string } | null
  /** The clients the switcher lists. */
  clients: Array<SwitcherClient>
  /** The client whose page is open; undefined on the agency's pages. */
  clientId: number | undefined
  /** Whether Health's red mark shows. */
  healthFailing: boolean
  children: ReactNode
}) {
  const current =
    clientId === undefined
      ? null
      : (clients.find((client) => client.id === clientId) ?? null)
  if (staff === null)
    return (
      <div className="min-h-screen bg-neutral-50 text-neutral-900">
        {children}
      </div>
    )
  return (
    <div className="flex min-h-screen flex-col bg-neutral-50 text-neutral-900">
      <header className="flex h-14 items-center justify-between border-b border-neutral-200 bg-white px-6">
        <div className="flex items-center gap-6">
          <Link to="/" className="text-base font-semibold">
            {appName}
          </Link>
          <Switcher clients={clients} current={current} />
        </div>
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
          <p className="truncate px-3 pb-2 text-xs uppercase text-neutral-500">
            {current?.name ?? 'Agency'}
          </p>
          <ul className="space-y-1">
            {current === null
              ? agencyPages.map((page) => (
                  <li key={page.to}>
                    <Link
                      to={page.to}
                      className={pageLink}
                      activeProps={activePage}
                      // The Dashboard's address, /, starts every other's.
                      activeOptions={{ exact: page.to === '/' }}
                    >
                      {page.label}
                      {page.to === '/health' && healthFailing ? (
                        <FailingMark />
                      ) : null}
                    </Link>
                  </li>
                ))
              : clientPages.map((page) => (
                  <li key={page.to}>
                    <Link
                      to={page.to}
                      params={{ clientId: String(current.id) }}
                      className={pageLink}
                      activeProps={activePage}
                      activeOptions={{ exact: true, includeSearch: false }}
                    >
                      {page.label}
                    </Link>
                  </li>
                ))}
          </ul>
          {current === null ? null : (
            // Health is the agency's, and shows from a client's pages too.
            <ul className="mt-3 border-t border-neutral-200 pt-3">
              <li>
                <Link to="/health" className={pageLink}>
                  Health
                  {healthFailing ? <FailingMark /> : null}
                </Link>
              </li>
            </ul>
          )}
        </nav>
        <main className="min-w-0 flex-1 p-8">{children}</main>
      </div>
    </div>
  )
}
