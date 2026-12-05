// The top of a client's Leads page: how the last 30 days went, by week and by Source.
import { periodDays } from '../domain/activity.ts'
import { leadStateNames, leadStates } from '../domain/lead.ts'
import type { LeadState } from '../domain/lead.ts'
import type { Leads } from '../server/functions/leads.ts'

const day = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

const stateFill: Record<LeadState, string> = {
  'never-reached': 'bg-red-400',
  'needs-follow-up': 'bg-amber-400',
  reached: 'bg-emerald-500',
}

const people = (count: number): string =>
  `${String(count)} ${count === 1 ? 'person' : 'people'}`

function Figure({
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
    <div
      role="group"
      aria-label={label}
      className="rounded border border-neutral-200 bg-white px-4 py-3"
    >
      <p className="flex items-center gap-2 text-sm text-neutral-600">
        {swatch && (
          <span aria-hidden className={`size-2.5 rounded-sm ${swatch}`} />
        )}
        {label}
      </p>
      <p
        data-figure
        className="text-2xl font-semibold text-neutral-900 tabular-nums"
      >
        {value}
      </p>
      {note !== undefined && <p className="text-xs text-neutral-600">{note}</p>}
    </div>
  )
}

/** The four numbers, the bar that splits them, the weekly chart and the Source table. */
export function LeadAnalytics({ leads }: { leads: Leads }) {
  const { counts } = leads
  return (
    <section aria-label="Analytics" className="mb-6 space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure
          label="Reached out"
          value={counts.all}
          note={`${String(leads.newCount)} new`}
        />
        {[...leadStates].reverse().map((state) => (
          <Figure
            key={state}
            label={leadStateNames[state]}
            value={counts[state]}
            swatch={stateFill[state]}
          />
        ))}
      </div>
      <SplitBar leads={leads} />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
        <WeeklyChart leads={leads} />
        <SourceTable leads={leads} />
      </div>
    </section>
  )
}

function SplitBar({ leads }: { leads: Leads }) {
  const { counts } = leads
  if (counts.all === 0)
    return (
      <div
        aria-hidden
        className="h-3 rounded bg-neutral-100"
        title="Nobody reached out"
      />
    )
  const shown = [...leadStates].reverse().filter((state) => counts[state] > 0)
  return (
    <div
      role="img"
      aria-label={shown
        .map((state) => `${leadStateNames[state]} ${String(counts[state])}`)
        .join(', ')}
      className="flex h-3 gap-0.5"
    >
      {shown.map((state) => (
        <div
          key={state}
          title={`${leadStateNames[state]}: ${people(counts[state])}`}
          className={`h-full rounded-sm ${stateFill[state]}`}
          style={{ flexGrow: counts[state], flexBasis: 0 }}
        />
      ))}
    </div>
  )
}

function WeeklyChart({ leads }: { leads: Leads }) {
  const most = Math.max(0, ...leads.weeks.map((week) => week.people))
  return (
    <figure className="rounded border border-neutral-200 bg-white p-4">
      <figcaption className="mb-3 text-sm font-medium">
        People who reached out, by week
        <span className="block text-xs font-normal text-neutral-600">
          The last {leads.weeks.length || 26} weeks; each person once a week
        </span>
      </figcaption>
      {leads.counts.all === 0 ? (
        <p className="py-10 text-center text-sm text-neutral-600">
          Nobody reached out in the last {periodDays} days.
        </p>
      ) : (
        <>
          <ol
            aria-label="People who reached out each week"
            className="flex h-40 items-end gap-0.5 border-b border-neutral-300"
          >
            {leads.weeks.map((week) => {
              const label = `Week to ${day.format(new Date(week.end))}: ${people(week.people)}`
              return (
                <li
                  key={week.end}
                  aria-label={label}
                  title={label}
                  className="group flex h-full flex-1 items-end hover:bg-neutral-50"
                >
                  <div
                    className="w-full rounded-t bg-sky-600 group-hover:bg-sky-700"
                    style={{
                      height: `${String(most === 0 ? 0 : (week.people / most) * 100)}%`,
                    }}
                  />
                </li>
              )
            })}
          </ol>
          <div
            aria-hidden
            className="mt-1 flex justify-between text-xs text-neutral-500 tabular-nums"
          >
            <span>{day.format(new Date(leads.weeks[0]?.start ?? 0))}</span>
            <span>Most in a week: {most}</span>
            <span>{day.format(new Date(leads.weeks.at(-1)?.end ?? 0))}</span>
          </div>
        </>
      )}
    </figure>
  )
}

function SourceTable({ leads }: { leads: Leads }) {
  return (
    <table
      aria-label="People by Source"
      className="w-full border-collapse rounded border border-neutral-200 bg-white text-left text-sm"
    >
      <caption className="pb-2 text-left text-sm font-medium">
        People by Source
      </caption>
      <thead>
        <tr className="border-b border-neutral-200 text-neutral-500">
          <th className="px-3 py-2 font-medium">Source</th>
          <th className="px-3 py-2 text-right font-medium">People</th>
          <th className="px-3 py-2 text-right font-medium">Never reached</th>
        </tr>
      </thead>
      <tbody>
        {leads.sources.length === 0 ? (
          <tr>
            <td colSpan={3} className="px-3 py-4 text-neutral-600">
              Nobody reached out in the last {periodDays} days.
            </td>
          </tr>
        ) : (
          leads.sources.map((each) => (
            <tr
              key={each.source ?? ''}
              className="border-b border-neutral-100 last:border-0"
            >
              <td className="px-3 py-2">
                {each.source ?? (
                  <span className="text-neutral-400">Unknown source</span>
                )}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {each.people}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {each.neverReached}
              </td>
            </tr>
          ))
        )}
      </tbody>
      <tfoot>
        <tr className="border-t border-neutral-200 font-medium">
          <td className="px-3 py-2">All</td>
          <td className="px-3 py-2 text-right tabular-nums">
            {leads.counts.all}
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            {leads.counts['never-reached']}
          </td>
        </tr>
      </tfoot>
    </table>
  )
}
