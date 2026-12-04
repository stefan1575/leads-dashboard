import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { partNames, statusNames } from '#/domain/health'
import { checkHealthNow, getHealth } from '#/server/functions/health'
import type { HealthStatus } from '#/domain/health'
import type { ChangeRow, PartRow } from '#/server/functions/health'

export const Route = createFileRoute('/health')({
  loader: () => getHealth(),
  component: HealthPage,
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
    second: '2-digit',
    timeZone: 'UTC',
  })} UTC`

const badge: Record<HealthStatus, string> = {
  ok: 'bg-emerald-50 text-emerald-800',
  failing: 'bg-red-50 text-red-800',
  notReached: 'bg-neutral-100 text-neutral-600',
}

function Status({ status }: { status: HealthStatus | null }) {
  if (status === null)
    return <span className="text-neutral-500">Not checked yet</span>
  return (
    <span className={`whitespace-nowrap rounded px-2 py-0.5 ${badge[status]}`}>
      {statusNames[status]}
    </span>
  )
}

function HealthPage() {
  const { parts, changes } = Route.useLoaderData()
  const router = useRouter()
  const [checking, setChecking] = useState(false)

  // The checks also run by themselves with every timed read; show them as they do.
  useEffect(() => {
    const timer = setInterval(() => {
      void router.invalidate()
    }, 10_000)
    return () => {
      clearInterval(timer)
    }
  }, [router])

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h1 className="text-2xl font-semibold">Health</h1>
          <p className="text-sm text-neutral-600">
            Each part between the call tracker and the app. The API&apos;s parts
            are checked in order with every timed read: when one fails, the ones
            after it are not reached.
          </p>
        </div>
        <button
          type="button"
          disabled={checking}
          className="shrink-0 rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
          onClick={() => {
            setChecking(true)
            void checkHealthNow()
              .then(() => router.invalidate())
              .finally(() => {
                setChecking(false)
              })
          }}
        >
          {checking ? 'Checking…' : 'Check now'}
        </button>
      </div>

      <table
        aria-label="Parts"
        className="w-full table-fixed border-collapse rounded bg-white text-left text-sm shadow-sm"
      >
        <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
          <tr>
            <th className="w-56 px-3 py-2 font-medium">Part</th>
            <th className="w-32 px-3 py-2 font-medium">Status</th>
            <th className="w-48 px-3 py-2 font-medium">Last checked</th>
            <th className="w-48 px-3 py-2 font-medium">Failing since</th>
            <th className="px-3 py-2 font-medium">What it saw</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((row) => (
            <PartLine key={row.part} row={row} />
          ))}
        </tbody>
      </table>

      <section aria-labelledby="recent-changes" className="space-y-2">
        <h2 id="recent-changes" className="text-lg font-semibold">
          Recent changes
        </h2>
        {changes.length === 0 ? (
          <p className="text-sm text-neutral-600">No part has changed yet.</p>
        ) : (
          <table
            aria-label="Recent changes"
            className="w-full table-fixed border-collapse rounded bg-white text-left text-sm shadow-sm"
          >
            <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
              <tr>
                <th className="w-48 px-3 py-2 font-medium">When</th>
                <th className="w-56 px-3 py-2 font-medium">Part</th>
                <th className="w-64 px-3 py-2 font-medium">Change</th>
                <th className="px-3 py-2 font-medium">What it saw</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((change, i) => (
                <ChangeLine
                  key={`${change.at}-${change.part}-${String(i)}`}
                  change={change}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

function PartLine({ row }: { row: PartRow }) {
  return (
    <tr className="border-b border-neutral-100 align-top last:border-0">
      <th scope="row" className="px-3 py-2 font-medium">
        {partNames[row.part]}
      </th>
      <td className="px-3 py-2">
        <Status status={row.status} />
      </td>
      <td className="px-3 py-2 tabular-nums text-neutral-700">
        {row.checkedAt === null ? (
          '—'
        ) : (
          <time dateTime={row.checkedAt}>{when(row.checkedAt)}</time>
        )}
      </td>
      <td className="px-3 py-2 tabular-nums text-neutral-700">
        {row.since === null ? (
          '—'
        ) : (
          <time dateTime={row.since}>{when(row.since)}</time>
        )}
      </td>
      <td className="break-words px-3 py-2 text-neutral-700">
        {row.status === 'notReached'
          ? 'A part before it failed, so it was not tried.'
          : row.message}
      </td>
    </tr>
  )
}

function ChangeLine({ change }: { change: ChangeRow }) {
  return (
    <tr className="border-b border-neutral-100 align-top last:border-0">
      <td className="px-3 py-2 tabular-nums text-neutral-700">
        <time dateTime={change.at}>{when(change.at)}</time>
      </td>
      <td className="px-3 py-2">{partNames[change.part]}</td>
      <td className="px-3 py-2">
        <span className="flex flex-wrap items-center gap-1">
          {change.from === null ? (
            <span className="text-neutral-500">First check</span>
          ) : (
            <Status status={change.from} />
          )}
          <span aria-hidden="true">→</span>
          <span className="sr-only">to</span>
          <Status status={change.to} />
        </span>
      </td>
      <td className="break-words px-3 py-2 text-neutral-700">
        {change.message}
      </td>
    </tr>
  )
}
