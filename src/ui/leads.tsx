import { Link } from '@tanstack/react-router'
import type { ActivityItem } from '../domain/activity.ts'
import { periodDays } from '../domain/activity.ts'
import type { ClientSummary } from '../domain/client.ts'
import { leadStateNames, leadStates } from '../domain/lead.ts'
import type { LeadRow, LeadState } from '../domain/lead.ts'
import type { LeadConversation, Leads } from '../server/functions/leads.ts'
import { length, recordingNote } from './activity.tsx'
import { LeadAnalytics } from './lead-analytics.tsx'

/** The Leads page's search: which tab, left out for All, and which Lead is open, if any. */
export interface LeadsSearch {
  state?: LeadState
  lead?: string
}

/** Reads the Leads page's search from the URL; anything it doesn't know is left out. */
export function leadsSearch(search: Record<string, unknown>): LeadsSearch {
  const state = leadStates.find((each) => each === search['state'])
  const lead = search['lead']
  return {
    ...(state ? { state } : {}),
    ...(typeof lead === 'string' && lead !== '' ? { lead } : {}),
  }
}

const date = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

const when = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
})

const stateLook: Record<LeadState, string> = {
  'never-reached': 'bg-red-50 text-red-800 ring-red-200',
  'needs-follow-up': 'bg-amber-50 text-amber-800 ring-amber-200',
  reached: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
}

function StateBadge({ state }: { state: LeadState }) {
  return (
    <span
      className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${stateLook[state]}`}
    >
      {leadStateNames[state]}
    </span>
  )
}

/** A client's Leads: one row per person, tabs by state with their counts, and the open Lead's conversation. */
export function ClientLeads({
  client,
  leads,
  search,
  conversation,
}: {
  client: ClientSummary | null
  leads: Leads
  search: LeadsSearch
  /** The open Lead's conversation; null when none is open or the client has no such Lead. */
  conversation: LeadConversation | null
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
  const shown = search.state
    ? leads.rows.filter((row) => row.state === search.state)
    : leads.rows
  const tabs: { state: LeadState | undefined; label: string; count: number }[] =
    [
      { state: undefined, label: 'All', count: leads.counts.all },
      ...leadStates.map((state) => ({
        state,
        label: leadStateNames[state],
        count: leads.counts[state],
      })),
    ]
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Leads</h1>
      <p className="mb-4 text-sm text-neutral-600">
        {client.name}’s people who called or texted in the last {periodDays}{' '}
        days
        {leads.since && leads.until && (
          <>
            , {date.format(new Date(leads.since))} to{' '}
            {date.format(new Date(leads.until))}
          </>
        )}
        . Times are UTC.
      </p>
      <LeadAnalytics leads={leads} />
      <nav
        aria-label="Lead states"
        className="mb-4 flex gap-1 border-b border-neutral-200 text-sm"
      >
        {tabs.map((tab) => {
          const current = tab.state === search.state
          return (
            <Link
              key={tab.label}
              to="/clients/$clientId"
              params={{ clientId: client.id }}
              search={{
                ...(tab.state ? { state: tab.state } : {}),
                ...(search.lead ? { lead: search.lead } : {}),
              }}
              aria-current={current ? 'page' : undefined}
              className={`-mb-px border-b-2 px-3 py-2 ${current ? 'border-neutral-900 font-medium text-neutral-900' : 'border-transparent text-neutral-600 hover:text-neutral-900'}`}
            >
              {tab.label}{' '}
              <span className="ml-1 rounded bg-neutral-100 px-1.5 text-xs text-neutral-600 tabular-nums">
                {tab.count}
              </span>
            </Link>
          )
        })}
      </nav>
      <div
        className={
          search.lead ? 'grid items-start gap-6 xl:grid-cols-[1fr_28rem]' : ''
        }
      >
        {shown.length === 0 ? (
          <p className="text-neutral-600">
            {leads.rows.length === 0
              ? `Nobody called or texted in the last ${String(periodDays)} days.`
              : `No Leads are ${leadStateNames[search.state ?? 'reached']}.`}
          </p>
        ) : (
          <LeadsTable clientId={client.id} rows={shown} search={search} />
        )}
        {search.lead !== undefined && (
          <ConversationPane conversation={conversation} />
        )}
      </div>
    </>
  )
}

function LeadsTable({
  clientId,
  rows,
  search,
}: {
  clientId: string
  rows: LeadRow[]
  search: LeadsSearch
}) {
  return (
    <table
      aria-label="Leads"
      className="w-full border-collapse rounded border border-neutral-200 bg-white text-left text-sm"
    >
      <thead>
        <tr className="border-b border-neutral-200 text-neutral-500">
          <th className="px-3 py-2 font-medium">Person</th>
          <th className="px-3 py-2 font-medium">State</th>
          <th className="px-3 py-2 font-medium">Source</th>
          <th className="px-3 py-2 font-medium">First contact</th>
          <th className="px-3 py-2 font-medium">Latest contact</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const open = row.id === search.lead
          return (
            <tr
              key={row.id}
              aria-current={open ? 'true' : undefined}
              className={`border-b border-neutral-100 last:border-0 ${open ? 'bg-neutral-100' : 'hover:bg-neutral-50'}`}
            >
              <td className="px-3 py-2">
                <Link
                  to="/clients/$clientId"
                  params={{ clientId }}
                  search={{
                    ...(search.state ? { state: search.state } : {}),
                    lead: row.id,
                  }}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {row.name ?? row.number}
                </Link>
                {row.isNew && (
                  <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800">
                    New
                  </span>
                )}
                {row.name && (
                  <span className="block font-mono text-xs text-neutral-600">
                    {row.number}
                  </span>
                )}
              </td>
              <td className="px-3 py-2">
                <StateBadge state={row.state} />
              </td>
              <td className="px-3 py-2 text-neutral-700">
                {row.source ?? (
                  <span className="text-neutral-400">Unknown source</span>
                )}
              </td>
              <td className="px-3 py-2 whitespace-nowrap text-neutral-700 tabular-nums">
                {when.format(new Date(row.firstAt))}
              </td>
              <td className="px-3 py-2 whitespace-nowrap text-neutral-700 tabular-nums">
                {when.format(new Date(row.latestAt))}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function ConversationPane({
  conversation,
}: {
  conversation: LeadConversation | null
}) {
  if (!conversation)
    return (
      <aside className="rounded border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
        This client has no such Lead.
      </aside>
    )
  const person = conversation.name ?? conversation.number
  return (
    <aside
      aria-label={`Conversation with ${person}`}
      className="rounded border border-neutral-200 bg-white"
    >
      <header className="border-b border-neutral-200 px-4 py-3">
        <h2 className="font-semibold">{person}</h2>
        {conversation.name && (
          <p className="font-mono text-xs text-neutral-600">
            {conversation.number}
          </p>
        )}
        <p className="mt-1 flex justify-between text-xs text-neutral-500">
          <span>{person}</span>
          <span>The client</span>
        </p>
      </header>
      <ol className="space-y-3 p-4">
        {conversation.items.map((item) => (
          <Turn key={item.id} item={item} />
        ))}
      </ol>
    </aside>
  )
}

/** One call or text: the person's on the left, the client's on the right. */
function Turn({ item }: { item: ActivityItem }) {
  const theirs = item.direction === 'inbound'
  const label = `${theirs ? 'Incoming' : 'Outgoing'} ${item.kind}`
  return (
    <li
      aria-label={`${label}, ${when.format(new Date(item.at))}`}
      className={`flex ${theirs ? 'justify-start' : 'justify-end'}`}
    >
      <div
        className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${theirs ? 'bg-neutral-100' : 'bg-sky-50 ring-1 ring-sky-100 ring-inset'}`}
      >
        <p className="mb-1 text-xs text-neutral-500">
          {label} · {when.format(new Date(item.at))}
          {item.source && <> · {item.source}</>}
        </p>
        {item.kind === 'text' ? (
          <p>{item.body}</p>
        ) : (
          <>
            <p>
              {item.status === 'answered' ? (
                'Answered'
              ) : (
                <span className="text-amber-700">Missed</span>
              )}{' '}
              <span className="text-neutral-500 tabular-nums">
                {length(item.durationSeconds)}
              </span>
            </p>
            {item.recording === 'ready' ? (
              <audio
                controls
                preload="none"
                src={`/api/recordings/${item.id}`}
                aria-label={`Recording of the call at ${when.format(new Date(item.at))}`}
                className="mt-2 w-72 max-w-full"
              />
            ) : (
              item.status === 'answered' && (
                <p
                  className={`mt-1 text-xs ${item.recording === 'gone' ? 'text-amber-700' : 'text-neutral-500'}`}
                >
                  {recordingNote(item)}
                </p>
              )
            )}
          </>
        )}
      </div>
    </li>
  )
}
