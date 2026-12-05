import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { periodDays } from '../domain/activity.ts'
import type { DashboardRow } from '../domain/dashboard.ts'
import { leadStateNames } from '../domain/lead.ts'
import type { Dashboard } from '../server/functions/dashboard.ts'
import { countOf } from './messages.tsx'

const date = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

const when = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
})

/** The agency's Dashboard: what waits in Unassigned, and every active client, the one that needs attention most first. */
export function DashboardPage({ dashboard }: { dashboard: Dashboard }) {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Dashboard</h1>
      <p className="mb-4 text-sm text-neutral-600">
        Every active client’s people who called or texted in the last{' '}
        {periodDays} days
        {dashboard.since && dashboard.until && (
          <>
            , {date.format(new Date(dashboard.since))} to{' '}
            {date.format(new Date(dashboard.until))}
          </>
        )}
        , the one that needs attention most first. Times are UTC.
      </p>
      <section
        aria-label="Unassigned"
        className="mb-4 rounded border border-neutral-200 bg-white px-4 py-3 text-sm"
      >
        <Link to="/unassigned" className="font-medium underline">
          {dashboard.unassigned === 0
            ? 'Nothing is waiting in Unassigned.'
            : `${countOf(dashboard.unassigned)} ${dashboard.unassigned === 1 ? 'is' : 'are'} waiting in Unassigned.`}
        </Link>
      </section>
      {dashboard.rows.length === 0 ? (
        <p className="text-neutral-600">
          The agency has no active client yet. Add one on the{' '}
          <Link to="/clients" className="underline">
            Clients
          </Link>{' '}
          page.
        </p>
      ) : (
        <ClientsTable rows={dashboard.rows} />
      )}
    </>
  )
}

function ClientsTable({ rows }: { rows: DashboardRow[] }) {
  return (
    <table
      aria-label="Clients"
      className="w-full border-collapse rounded border border-neutral-200 bg-white text-left text-sm"
    >
      <thead>
        <tr className="border-b border-neutral-200 text-neutral-500">
          <th className="px-3 py-2 font-medium">Client</th>
          <th className="px-3 py-2 text-right font-medium">Reached out</th>
          <th className="px-3 py-2 text-right font-medium">
            {leadStateNames['never-reached']}
          </th>
          <th className="px-3 py-2 text-right font-medium">
            {leadStateNames['needs-follow-up']}
          </th>
          <th className="px-3 py-2 font-medium">Latest call or text in</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.clientId}
            className="border-b border-neutral-100 last:border-0 hover:bg-neutral-50"
          >
            <Cell clientId={row.clientId} first>
              <span className="font-medium">{row.name}</span>
            </Cell>
            <Cell clientId={row.clientId} figure>
              {row.counts.all}
            </Cell>
            <Cell clientId={row.clientId} figure>
              <span
                className={
                  row.counts['never-reached'] > 0
                    ? 'font-medium text-red-700'
                    : ''
                }
              >
                {row.counts['never-reached']}
              </span>
            </Cell>
            <Cell clientId={row.clientId} figure>
              <span
                className={
                  row.counts['needs-follow-up'] > 0
                    ? 'font-medium text-amber-700'
                    : ''
                }
              >
                {row.counts['needs-follow-up']}
              </span>
            </Cell>
            <Cell clientId={row.clientId}>
              {row.latestAt === null ? (
                <span className="text-neutral-500">None yet</span>
              ) : (
                <time dateTime={row.latestAt}>
                  {when.format(new Date(row.latestAt))}
                </time>
              )}
            </Cell>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * A cell of a client's row. Each one links to the client's Leads, so the whole row opens it; only the
 * first is in the tab order, so the keyboard stops once per row.
 */
function Cell({
  clientId,
  first = false,
  figure = false,
  children,
}: {
  clientId: string
  first?: boolean
  figure?: boolean
  children: ReactNode
}) {
  return (
    <td className="p-0">
      <Link
        to="/clients/$clientId"
        params={{ clientId }}
        tabIndex={first ? undefined : -1}
        className={`block px-3 py-2${figure ? ' text-right tabular-nums' : ''}`}
      >
        {children}
      </Link>
    </td>
  )
}
