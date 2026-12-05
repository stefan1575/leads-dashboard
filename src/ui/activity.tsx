import type { ActivityItem } from '../domain/activity.ts'
import { periodDays } from '../domain/activity.ts'
import type { ClientSummary } from '../domain/client.ts'
import type { Activity } from '../server/functions/activity.ts'
import { countOf } from './messages.tsx'

const dayName = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

const date = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
})

export function length(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes)}:${String(seconds % 60).padStart(2, '0')}`
}

function who(item: ActivityItem): string {
  return item.customerName ?? item.customerNumber
}

/** A client's Activity: every call and text of the last 30 days, under a heading per day. */
export function ClientActivity({
  client,
  activity,
}: {
  client: ClientSummary | null
  activity: Activity
}) {
  if (!client)
    return (
      <>
        <h1 className="mb-1 text-xl font-semibold">No such client</h1>
        <p className="text-neutral-600">
          This agency has no client here. Pick one in the switcher.
        </p>
      </>
    )
  const total = activity.days.reduce((sum, day) => sum + day.items.length, 0)
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Activity</h1>
      <p className="mb-6 text-sm text-neutral-600">
        {client.name}’s calls and texts of the last {periodDays} days
        {activity.since && activity.until && (
          <>
            , {date.format(new Date(activity.since))} to{' '}
            {date.format(new Date(activity.until))}
          </>
        )}
        . Times are UTC.
      </p>
      {total === 0 ? (
        <p className="text-neutral-600">
          No calls or texts in the last {periodDays} days.
        </p>
      ) : (
        <div className="space-y-6">
          <p className="text-sm font-medium">{countOf(total)}</p>
          {activity.days.map((day) => (
            <section key={day.day} aria-labelledby={`day-${day.day}`}>
              <h2
                id={`day-${day.day}`}
                className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-neutral-800"
              >
                {dayName.format(new Date(`${day.day}T00:00:00Z`))}
                <span className="font-normal text-neutral-500">
                  {countOf(day.items.length)}
                </span>
              </h2>
              <ul className="divide-y divide-neutral-100 rounded border border-neutral-200 bg-white">
                {day.items.map((item) => (
                  <li key={item.id}>
                    {item.kind === 'call' ? (
                      <Call item={item} />
                    ) : (
                      <Row item={item} />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  )
}

function Row({ item }: { item: ActivityItem }) {
  const incoming = item.direction === 'inbound'
  return (
    <div className="grid grid-cols-[4.5rem_8rem_minmax(10rem,14rem)_9rem_1fr] items-start gap-3 px-3 py-2 text-sm">
      <span className="text-neutral-500 tabular-nums">
        {clock.format(new Date(item.at))}
      </span>
      <span className="whitespace-nowrap">
        <span
          aria-hidden="true"
          className={incoming ? 'text-emerald-700' : 'text-sky-700'}
        >
          {incoming ? '↙' : '↗'}
        </span>{' '}
        {incoming ? 'Incoming' : 'Outgoing'} {item.kind}
      </span>
      <span>
        {item.customerName && (
          <span className="block">{item.customerName}</span>
        )}
        <span className="font-mono text-xs text-neutral-600">
          {item.customerNumber}
        </span>
      </span>
      <span className="text-neutral-700">
        {item.source ?? (
          <span className="text-neutral-400">Unknown source</span>
        )}
      </span>
      <span className="text-neutral-700">
        {item.kind === 'text' ? (
          item.body
        ) : (
          <>
            {item.status === 'answered' ? (
              'Answered'
            ) : (
              <span className="text-amber-700">Missed</span>
            )}{' '}
            <span className="text-neutral-500 tabular-nums">
              {length(item.durationSeconds)}
            </span>
          </>
        )}
      </span>
    </div>
  )
}

export function recordingNote(
  item: Extract<ActivityItem, { kind: 'call' }>,
): string {
  switch (item.recording) {
    case 'gone':
      return 'The call tracker no longer has this recording.'
    case 'waiting':
      return 'The recording isn’t copied from the call tracker yet.'
    case 'none':
    case 'ready':
      return item.status === 'missed'
        ? 'A missed call has no recording.'
        : 'The call tracker has no recording of this call.'
  }
}

/** A call: its row, which opens to its company, tracking number and recording. */
function Call({ item }: { item: Extract<ActivityItem, { kind: 'call' }> }) {
  return (
    <details className="group">
      <summary
        aria-label={`${item.direction === 'inbound' ? 'Incoming' : 'Outgoing'} call with ${who(item)} at ${clock.format(new Date(item.at))}`}
        className="cursor-pointer list-none hover:bg-neutral-50 group-open:bg-neutral-50 [&::-webkit-details-marker]:hidden"
      >
        <Row item={item} />
      </summary>
      <div className="space-y-2 border-t border-neutral-100 bg-neutral-50 px-3 py-3 pl-[5.25rem] text-sm">
        <p className="text-neutral-600">
          {item.companyName ?? item.companyId} · tracking number{' '}
          <span className="font-mono text-xs">{item.trackingNumber}</span>
        </p>
        {item.recording === 'ready' ? (
          <audio
            controls
            preload="none"
            src={`/api/recordings/${item.id}`}
            aria-label={`Recording of the call with ${who(item)}`}
            className="w-full max-w-md"
          />
        ) : (
          <p
            className={
              item.recording === 'gone' ? 'text-amber-700' : 'text-neutral-500'
            }
          >
            {recordingNote(item)}
          </p>
        )}
      </div>
    </details>
  )
}
