import { partNames, statusNames } from '../domain/health.ts'
import type { HealthChange, HealthRow, HealthStatus } from '../domain/health.ts'
import type { HealthPage as Health } from '../server/functions/health.ts'
import { useAction } from './action.ts'

const when = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
})

const at = (iso: string | null): string =>
  iso === null ? '—' : when.format(new Date(iso))

const statusStyle: Record<HealthStatus, string> = {
  ok: 'bg-green-100 text-green-800',
  failing: 'bg-red-100 text-red-800',
  not_reached: 'bg-neutral-100 text-neutral-600',
}

function Status({ status }: { status: HealthStatus | null }) {
  return (
    <span
      className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${status === null ? 'bg-neutral-100 text-neutral-500' : statusStyle[status]}`}
    >
      {status === null ? 'Not checked yet' : statusNames[status]}
    </span>
  )
}

function PartsTable({ rows, label }: { rows: HealthRow[]; label: string }) {
  return (
    <table
      aria-label={label}
      className="w-full border-collapse bg-white text-left text-sm"
    >
      <thead>
        <tr className="border-b border-neutral-200 text-neutral-500">
          <th className="px-3 py-2 font-medium">Part</th>
          <th className="px-3 py-2 font-medium">Status</th>
          <th className="px-3 py-2 font-medium">Failing since (UTC)</th>
          <th className="px-3 py-2 font-medium">Last checked (UTC)</th>
          <th className="px-3 py-2 font-medium">Message</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.part} className="border-b border-neutral-100">
            <th scope="row" className="px-3 py-2 font-medium">
              {partNames[row.part]}
            </th>
            <td className="px-3 py-2">
              <Status status={row.status} />
            </td>
            <td className="px-3 py-2 whitespace-nowrap">
              {row.status === 'failing' ? at(row.failingSince) : '—'}
            </td>
            <td className="px-3 py-2 whitespace-nowrap">{at(row.checkedAt)}</td>
            <td className="px-3 py-2 break-all text-neutral-700">
              {row.message ?? '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Changes({ changes }: { changes: HealthChange[] }) {
  if (changes.length === 0)
    return <p className="text-neutral-600">No changes yet.</p>
  return (
    <table
      aria-label="Recent changes"
      className="w-full border-collapse bg-white text-left text-sm"
    >
      <thead>
        <tr className="border-b border-neutral-200 text-neutral-500">
          <th className="px-3 py-2 font-medium">When (UTC)</th>
          <th className="px-3 py-2 font-medium">Part</th>
          <th className="px-3 py-2 font-medium">Change</th>
          <th className="px-3 py-2 font-medium">Message</th>
        </tr>
      </thead>
      <tbody>
        {changes.map((change) => (
          <tr key={change.id} className="border-b border-neutral-100">
            <td className="px-3 py-2 whitespace-nowrap">{at(change.at)}</td>
            <td className="px-3 py-2">{partNames[change.part]}</td>
            <td className="px-3 py-2 whitespace-nowrap">
              {change.from === null ? 'First check' : statusNames[change.from]}{' '}
              → {statusNames[change.to]}
            </td>
            <td className="px-3 py-2 break-all text-neutral-700">
              {change.message ?? '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Each part between the call tracker and the app, as last checked, with Check now and Recent changes. */
export function HealthPage({
  health,
  onCheckNow,
}: {
  health: Health
  onCheckNow: () => Promise<void>
}) {
  const checking = useAction(onCheckNow, () => undefined)
  const several = health.connections.length > 1
  return (
    <>
      <div className="mb-4 flex items-center gap-4">
        <h1 className="text-xl font-semibold">Health</h1>
        <button
          type="button"
          disabled={checking.pending}
          className="rounded border border-neutral-300 bg-white px-3 py-1 text-sm hover:bg-neutral-100 disabled:opacity-50"
          onClick={() => {
            checking.start()
          }}
        >
          {checking.pending ? 'Checking…' : 'Check now'}
        </button>
        {checking.failed && (
          <span role="alert" className="text-sm text-red-700">
            The check didn’t run. Try again.
          </span>
        )}
      </div>
      <div className="space-y-6">
        {health.connections.map((connection, index) => (
          <section key={connection.connectionId ?? 'none'}>
            {several && (
              <h2 className="mb-2 font-medium">
                Call tracker connection {String(index + 1)}
              </h2>
            )}
            <PartsTable
              rows={connection.rows}
              label={
                several ? `Parts of connection ${String(index + 1)}` : 'Parts'
              }
            />
          </section>
        ))}
        <section>
          <h2 className="mb-2 text-lg font-semibold">Recent changes</h2>
          <Changes changes={health.changes} />
        </section>
      </div>
    </>
  )
}
