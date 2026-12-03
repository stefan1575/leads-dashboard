import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'

import { listDeliveries } from '#/server/functions/deliveries'
import type { DeliveryRow } from '#/server/functions/deliveries'

export const Route = createFileRoute('/deliveries')({
  loader: () => listDeliveries(),
  component: Deliveries,
})

const shownItems = 4

function Deliveries() {
  const deliveries = Route.useLoaderData()
  const router = useRouter()

  // New deliveries arrive all the time; show them as they do.
  useEffect(() => {
    const timer = setInterval(() => {
      void router.invalidate()
    }, 10_000)
    return () => {
      clearInterval(timer)
    }
  }, [router])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Deliveries</h1>
        <p className="text-sm text-neutral-600">
          Everything the call tracker has sent, exactly as received, newest
          first.
        </p>
      </div>
      {deliveries.length === 0 ? (
        <p className="text-sm text-neutral-600">Nothing has come in yet.</p>
      ) : (
        <table className="w-full table-fixed border-collapse rounded bg-white text-left text-sm shadow-sm">
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="w-48 px-3 py-2 font-medium">Received</th>
              <th className="w-24 px-3 py-2 font-medium">From</th>
              <th className="w-64 px-3 py-2 font-medium">Request</th>
              <th className="px-3 py-2 font-medium">What it holds</th>
              <th className="w-40 px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {deliveries.map((delivery) => (
              <DeliveryLine key={delivery.id} delivery={delivery} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function DeliveryLine({ delivery }: { delivery: DeliveryRow }) {
  const more = delivery.items.length - shownItems
  return (
    <tr className="border-b border-neutral-100 align-top last:border-0">
      <td className="px-3 py-2 tabular-nums text-neutral-700">
        {new Date(delivery.receivedAt).toLocaleString()}
      </td>
      <td className="px-3 py-2">
        {delivery.channel === 'webhook' ? 'Webhook' : 'API'}
      </td>
      <td className="truncate px-3 py-2 font-mono text-xs text-neutral-600">
        {delivery.request}
      </td>
      <td className="px-3 py-2">
        {delivery.items.length === 0 ? (
          <span className="text-neutral-500">Nothing</span>
        ) : (
          <ul className="space-y-0.5">
            {delivery.items.slice(0, shownItems).map((item) => (
              <li key={`${item.kind}-${item.id}`} className="truncate">
                <span className="mr-2 inline-block w-20 text-xs uppercase text-neutral-500">
                  {item.kind}
                </span>
                {item.summary}
              </li>
            ))}
            {more > 0 ? (
              <li className="text-xs text-neutral-500">
                and {String(more)} more
              </li>
            ) : null}
          </ul>
        )}
      </td>
      <td className="px-3 py-2">
        {delivery.accepted ? (
          <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-800">
            Accepted
          </span>
        ) : (
          <span className="rounded bg-red-50 px-2 py-0.5 text-red-800">
            Refused: {delivery.refusal}
          </span>
        )}
      </td>
    </tr>
  )
}
