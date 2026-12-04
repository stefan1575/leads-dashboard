import { contents } from '../domain/delivery.ts'
import type { DeliverySummary } from '../domain/delivery.ts'

const when = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
})

/** Everything that has come in from the call tracker, newest first. */
export function DeliveriesTable({
  deliveries,
}: {
  deliveries: DeliverySummary[]
}) {
  if (deliveries.length === 0)
    return (
      <p className="text-neutral-600">
        Nothing has come in from the call tracker yet.
      </p>
    )
  return (
    <table className="w-full border-collapse bg-white text-left text-sm">
      <thead>
        <tr className="border-b border-neutral-200 text-neutral-500">
          <th className="px-3 py-2 font-medium">Received (UTC)</th>
          <th className="px-3 py-2 font-medium">From</th>
          <th className="px-3 py-2 font-medium">Holds</th>
          <th className="px-3 py-2 font-medium">Kept as</th>
          <th className="px-3 py-2 font-medium">Request</th>
        </tr>
      </thead>
      <tbody>
        {deliveries.map((delivery) => (
          <tr key={delivery.id} className="border-b border-neutral-100">
            <td className="px-3 py-2 whitespace-nowrap">
              {when.format(new Date(delivery.receivedAt))}
            </td>
            <td className="px-3 py-2">
              {delivery.channel === 'webhook' ? 'Webhook' : 'API'}
            </td>
            <td className="px-3 py-2">{contents(delivery)}</td>
            <td className="px-3 py-2">
              {delivery.accepted ? (
                'Accepted'
              ) : (
                <span className="text-red-700">
                  Refused: {delivery.refusedBecause}
                </span>
              )}
            </td>
            <td className="max-w-md truncate px-3 py-2 font-mono text-xs text-neutral-500">
              {delivery.request}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
