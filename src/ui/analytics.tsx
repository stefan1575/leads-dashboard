import { chartWeeks } from '#/domain/analytics'
import { leadStates, stateLabel } from '#/domain/lead'
import type { LeadState } from '#/domain/lead'
import type { Analytics } from '#/server/functions/leads'

/** The fill of each state's part of the bar, as on the Leads' state badges. */
const stateFill: Record<LeadState, string> = {
  'never-reached': 'bg-red-400',
  'needs-follow-up': 'bg-amber-400',
  reached: 'bg-emerald-500',
}

const weekLabel = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

const people = (count: number): string =>
  `${String(count)} ${count === 1 ? 'person' : 'people'}`

function Stat({
  label,
  value,
  note,
  swatch,
}: {
  label: string
  value: number
  note?: string
  swatch?: string
}) {
  return (
    <div className="rounded bg-white px-4 py-3 shadow-sm">
      <dt className="flex items-center gap-2 text-xs font-medium uppercase text-neutral-500">
        {swatch === undefined ? null : (
          <span aria-hidden className={`size-2 rounded-full ${swatch}`} />
        )}
        {label}
      </dt>
      <dd className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {note === undefined ? null : (
          <span className="text-sm text-neutral-600">{note}</span>
        )}
      </dd>
    </div>
  )
}

/** How the last 30 days went: four numbers and one bar splitting everyone by state. */
function Summary({ summary }: { summary: Analytics['summary'] }) {
  const { counts } = summary
  return (
    <section aria-label="Last 30 days" className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Reached out"
          value={counts.all}
          note={`${String(summary.new)} new`}
        />
        {[...leadStates].reverse().map((state) => (
          <Stat
            key={state}
            label={stateLabel[state]}
            value={counts[state]}
            swatch={stateFill[state]}
          />
        ))}
      </dl>
      <div
        role="img"
        aria-label={leadStates
          .map((state) => `${stateLabel[state]} ${String(counts[state])}`)
          .join(', ')}
        className="flex h-3 overflow-hidden rounded-full bg-neutral-200"
      >
        {[...leadStates]
          .reverse()
          .map((state) =>
            counts[state] === 0 ? null : (
              <div
                key={state}
                className={stateFill[state]}
                style={{ flexGrow: counts[state] }}
              />
            ),
          )}
      </div>
    </section>
  )
}

/** People who reached out each week, the current week last. */
function WeeklyChart({ weeks }: { weeks: Analytics['weeks'] }) {
  const most = Math.max(0, ...weeks.map((week) => week.people))
  const first = weeks[0]
  const last = weeks.at(-1)
  return (
    <section
      aria-label="People who reached out by week"
      className="rounded bg-white p-4 shadow-sm"
    >
      <h2 className="text-sm font-semibold">People who reached out by week</h2>
      <p className="text-xs text-neutral-500">
        The last {chartWeeks} weeks, each person once a week.
      </p>
      <div className="mt-3 flex gap-2">
        <div className="flex w-6 flex-col justify-between text-right text-[0.65rem] tabular-nums text-neutral-500">
          <span>{most}</span>
          <span>0</span>
        </div>
        <ol className="flex h-36 flex-1 items-end gap-0.5 border-b border-l border-neutral-200 px-0.5">
          {weeks.map((week) => (
            <li
              key={week.start}
              aria-label={`Week of ${weekLabel(week.start)}: ${people(week.people)}`}
              title={`Week of ${weekLabel(week.start)}: ${people(week.people)}`}
              className="flex h-full flex-1 items-end"
            >
              <div
                className="w-full rounded-t-sm bg-sky-600"
                style={{
                  height:
                    most === 0 ? 0 : `${String((week.people / most) * 100)}%`,
                }}
              />
            </li>
          ))}
        </ol>
      </div>
      <div className="ml-8 mt-1 flex justify-between text-[0.65rem] text-neutral-500">
        <span>{first === undefined ? null : weekLabel(first.start)}</span>
        <span>{last === undefined ? null : weekLabel(last.start)}</span>
      </div>
      {most === 0 ? (
        <p className="mt-2 text-sm text-neutral-600">
          Nobody reached out in the last 30 days.
        </p>
      ) : null}
    </section>
  )
}

/** The period's people by the Source of their first call or text to the client. */
function Sources({ sources }: { sources: Analytics['sources'] }) {
  return (
    <section
      aria-label="People by Source"
      className="rounded bg-white p-4 shadow-sm"
    >
      <h2 className="text-sm font-semibold">People by Source</h2>
      <p className="text-xs text-neutral-500">
        The last 30 days, by where each person first reached out.
      </p>
      {sources.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-600">
          Nobody called or texted in the last 30 days.
        </p>
      ) : (
        <table className="mt-2 w-full table-fixed text-left text-sm">
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="py-1.5 font-medium">Source</th>
              <th className="w-20 py-1.5 text-right font-medium">People</th>
              <th className="w-32 py-1.5 text-right font-medium">
                Never reached
              </th>
            </tr>
          </thead>
          <tbody>
            {sources.map((row) => (
              <tr
                key={row.source}
                className="border-b border-neutral-100 last:border-0"
              >
                <td className="truncate py-1.5 text-neutral-800">
                  {row.source}
                </td>
                <td className="py-1.5 text-right tabular-nums">{row.people}</td>
                <td
                  className={`py-1.5 text-right tabular-nums ${row.neverReached > 0 ? 'font-medium text-red-700' : 'text-neutral-500'}`}
                >
                  {row.neverReached}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** A client's analytics, for the top of its Leads. */
export function AnalyticsView({ analytics }: { analytics: Analytics }) {
  return (
    <div className="space-y-4">
      <Summary summary={analytics.summary} />
      <div className="grid gap-4 lg:grid-cols-2">
        <WeeklyChart weeks={analytics.weeks} />
        <Sources sources={analytics.sources} />
      </div>
    </div>
  )
}
