import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'

import { getDashboard } from '#/server/functions/dashboard'
import type { DashboardRow } from '#/domain/dashboard'

/** The agency side opens on the Dashboard: every active client at a glance. */
export const Route = createFileRoute('/')({
  loader: () => getDashboard(),
  component: DashboardPage,
})

/**
 * The server renders this first and the browser then takes it over, so both
 * must write the same text: one locale and one time zone, named on screen.
 */
const when = (iso: string): string =>
  `${new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })} UTC`

const plural = (n: number, one: string, many: string): string =>
  `${String(n)} ${n === 1 ? one : many}`

function DashboardPage() {
  const { clients, unassigned } = Route.useLoaderData()
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-neutral-600">
          Every active client in the last 30 days, the ones with the most people
          waiting first. Pick one to open its Leads.
        </p>
      </div>
      <p
        aria-label="Unassigned"
        className={`rounded border px-4 py-2 text-sm ${
          unassigned === 0
            ? 'border-neutral-200 bg-white text-neutral-600'
            : 'border-amber-200 bg-amber-50 text-amber-900'
        }`}
      >
        <Link to="/unassigned" className="font-medium underline">
          {plural(unassigned, 'call or text', 'calls and texts')}
        </Link>{' '}
        {unassigned === 1 ? 'is' : 'are'} waiting in Unassigned, linked to no
        client yet.
      </p>
      {clients.length === 0 ? (
        <p className="text-sm text-neutral-600">
          There are no active clients yet. Add one on the{' '}
          <Link to="/clients" className="underline">
            Clients
          </Link>{' '}
          page.
        </p>
      ) : (
        <div className="overflow-x-auto rounded shadow-sm">
          <table
            aria-label="Clients"
            className="w-full min-w-[48rem] table-fixed border-collapse bg-white text-left text-sm"
          >
            <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2 font-medium">Client</th>
                <th className="w-32 px-3 py-2 text-right font-medium">
                  Reached out
                </th>
                <th className="w-36 px-3 py-2 text-right font-medium">
                  Never reached
                </th>
                <th className="w-36 px-3 py-2 text-right font-medium">
                  Needs follow-up
                </th>
                <th className="w-48 px-3 py-2 font-medium">
                  Latest call or text in
                </th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => (
                <ClientRow key={client.id} client={client} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** A client's row: clicking anywhere on it opens its Leads, as its name's link does. */
function ClientRow({ client }: { client: DashboardRow }) {
  const navigate = useNavigate()
  const clientId = String(client.id)
  const count = (n: number, look: string) => (
    <td
      className={`px-3 py-2 text-right tabular-nums ${n === 0 ? 'text-neutral-400' : look}`}
    >
      {n}
    </td>
  )
  return (
    <tr
      className="cursor-pointer border-b border-neutral-100 last:border-0 hover:bg-neutral-50"
      onClick={(event) => {
        // A click on the link itself is the link's.
        if (event.target instanceof Element && event.target.closest('a')) return
        void navigate({ to: '/client/$clientId', params: { clientId } })
      }}
    >
      <td className="px-3 py-2">
        <Link
          to="/client/$clientId"
          params={{ clientId }}
          className="font-medium underline-offset-2 hover:underline"
        >
          {client.name}
        </Link>
        {client.companies === 0 ? (
          <span className="block text-xs text-neutral-500">
            No company linked yet
          </span>
        ) : null}
      </td>
      {count(client.reachedOut, 'text-neutral-900')}
      {count(client.neverReached, 'font-medium text-red-800')}
      {count(client.needsFollowUp, 'font-medium text-amber-800')}
      <td className="px-3 py-2 tabular-nums text-neutral-700">
        {client.latestInAt === null ? (
          <span className="text-neutral-400">None yet</span>
        ) : (
          <time dateTime={client.latestInAt}>{when(client.latestInAt)}</time>
        )}
      </td>
    </tr>
  )
}
