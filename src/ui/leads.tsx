import { byDay } from '#/domain/activity'
import { pagerLinks } from '#/domain/client'
import { leadTabs, stateLabel, tabLabel } from '#/domain/lead'
import { recordingUrl } from '#/domain/recording'
import { length } from '#/ui/messages'
import type { LeadState, LeadTab } from '#/domain/lead'
import type { MessageItem } from '#/server/functions/clients'
import type { Conversation, LeadRow, Leads } from '#/server/functions/leads'
import type { ReactNode } from 'react'

const stateLook: Record<LeadState, string> = {
  'never-reached': 'bg-red-50 text-red-800 ring-red-200',
  'needs-follow-up': 'bg-amber-50 text-amber-800 ring-amber-200',
  reached: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
}

export function StateBadge({ state }: { state: LeadState }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${stateLook[state]}`}
    >
      {stateLabel[state]}
    </span>
  )
}

export function NewBadge() {
  return (
    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-sky-800">
      New
    </span>
  )
}

const when = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

/** A link to a tab of Leads, labelled with what is passed, marked current while its tab is shown. */
export type TabLink = (tab: LeadTab, label: ReactNode) => ReactNode

/** A link to one Lead's conversation, around what is passed. */
export type LeadLink = (lead: LeadRow, label: ReactNode) => ReactNode

/** A link to another page of the Leads of a tab. */
export type LeadsPageLink = (page: number, label: string) => ReactNode

/** The tabs of a client's Leads, each with its count. */
function Tabs({ list, tabLink }: { list: Leads; tabLink: TabLink }) {
  return (
    <nav
      aria-label="Lead states"
      className="flex gap-1 border-b border-neutral-200"
    >
      {leadTabs.map((tab) => (
        <span key={tab}>
          {tabLink(
            tab,
            <>
              {tabLabel(tab)}{' '}
              <span className="ml-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs tabular-nums text-neutral-700">
                {list.counts[tab]}
              </span>
            </>,
          )}
        </span>
      ))}
    </nav>
  )
}

/** The classes of a tab's link, the shown one marked. */
export const tabLook = (current: boolean): string =>
  `-mb-px inline-block border-b-2 px-3 py-2 text-sm ${
    current
      ? 'border-neutral-900 font-medium text-neutral-900'
      : 'border-transparent text-neutral-600 hover:text-neutral-900'
  }`

/** A client's Leads in one tab: one row per person, latest first, with the tabs above. */
export function LeadsList({
  list,
  tabLink,
  leadLink,
  pageLink,
}: {
  list: Leads
  tabLink: TabLink
  leadLink: LeadLink
  pageLink: LeadsPageLink
}) {
  const { newer, next } = pagerLinks(list.total, list.page, list.pageSize)
  return (
    <div className="space-y-4">
      <Tabs list={list} tabLink={tabLink} />
      {list.leads.length === 0 ? (
        <p className="text-sm text-neutral-600">
          {list.tab === 'all'
            ? 'Nobody called or texted in the last 30 days.'
            : `Nobody is ${tabLabel(list.tab)} in the last 30 days.`}
        </p>
      ) : (
        <div className="overflow-x-auto rounded shadow-sm">
          <table className="w-full min-w-[52rem] table-fixed border-collapse bg-white text-left text-sm">
            <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2 font-medium">Person</th>
                <th className="w-40 px-3 py-2 font-medium">State</th>
                <th className="w-48 px-3 py-2 font-medium">Source</th>
                <th className="w-40 px-3 py-2 font-medium">First contact</th>
                <th className="w-40 px-3 py-2 font-medium">Latest contact</th>
              </tr>
            </thead>
            <tbody>
              {list.leads.map((lead) => (
                <tr
                  key={lead.id}
                  className="border-b border-neutral-100 align-top last:border-0 hover:bg-neutral-50"
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      {leadLink(
                        lead,
                        <span className="tabular-nums">{lead.number}</span>,
                      )}
                      {lead.isNew ? <NewBadge /> : null}
                    </div>
                    {lead.name === null ? null : (
                      <span className="block truncate text-xs text-neutral-500">
                        {lead.name}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <StateBadge state={lead.state} />
                  </td>
                  <td className="truncate px-3 py-2 text-neutral-700">
                    {lead.source}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-neutral-700">
                    {when(lead.firstAt)}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-neutral-700">
                    {when(lead.latestAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {newer === null && next === null ? null : (
        <nav aria-label="Pages of Leads" className="flex gap-4 text-sm">
          {newer === null ? null : pageLink(newer, 'Newer')}
          {next === null ? null : pageLink(next, 'Next')}
        </nav>
      )}
    </div>
  )
}

const dayHeading = (day: Date): string =>
  day.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

const timeOfDay = (at: Date): string =>
  at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** What a call came to, e.g. "Answered call · 3:12". */
function callSummary(message: MessageItem): string {
  const status = message.status === 'answered' ? 'Answered' : 'Missed'
  const how = `${status} call`
  return message.durationSeconds === null || message.durationSeconds === 0
    ? how
    : `${how} · ${length(message.durationSeconds)}`
}

/** One call or text, on the person's side or the client's. */
function Bubble({
  message,
  person,
  client,
}: {
  message: MessageItem
  person: string
  client: string
}) {
  const fromPerson = message.direction === 'inbound'
  const who = fromPerson ? person : client
  const missed = message.kind === 'call' && message.status !== 'answered'
  return (
    <li
      aria-label={`${message.kind === 'call' ? 'Call' : 'Text'} from ${fromPerson ? 'them' : client}`}
      className={`flex ${fromPerson ? 'justify-start' : 'justify-end'}`}
    >
      <div
        className={`w-fit max-w-[36rem] space-y-1 rounded-lg px-3 py-2 text-sm shadow-sm ${
          fromPerson
            ? 'rounded-bl-sm bg-white ring-1 ring-neutral-200'
            : 'rounded-br-sm bg-neutral-800 text-white'
        }`}
      >
        <p
          className={`text-xs ${fromPerson ? 'text-neutral-500' : 'text-neutral-300'}`}
        >
          {who} ·{' '}
          <time dateTime={message.occurredAt}>
            {timeOfDay(new Date(message.occurredAt))}
          </time>{' '}
          · {message.source}
        </p>
        {message.kind === 'text' ? (
          <p className="whitespace-pre-wrap break-words">
            {message.body ?? ''}
          </p>
        ) : (
          <p className={missed ? 'font-medium' : undefined}>
            {callSummary(message)}
          </p>
        )}
        {message.recording === 'copied' ? (
          <audio
            controls
            preload="none"
            src={recordingUrl(message.id)}
            aria-label={`Recording of the call at ${timeOfDay(new Date(message.occurredAt))}`}
            className="mt-1 w-80 max-w-full"
          />
        ) : message.recording === 'gone' ? (
          <p className="text-xs opacity-75">
            The call tracker no longer has its recording
          </p>
        ) : message.recording === 'waiting' ? (
          <p className="text-xs opacity-75">Recording not copied yet</p>
        ) : null}
      </div>
    </li>
  )
}

/** A Lead's calls and texts with the client, oldest first: the person's on the left, the client's on the right. */
export function ConversationView({
  conversation: { lead, messages },
  client,
}: {
  conversation: Conversation
  client: string
}) {
  const person = lead.name ?? lead.number
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex justify-between text-xs uppercase text-neutral-500">
        <span>{person}</span>
        <span>{client}</span>
      </div>
      {byDay(messages, dayHeading).map(({ day, items }) => (
        <section key={day} aria-label={day} className="space-y-3">
          <h2 className="text-center text-xs font-semibold text-neutral-500">
            {day}
          </h2>
          <ol className="space-y-3">
            {items.map((message) => (
              <Bubble
                key={message.id}
                message={message}
                person={person}
                client={client}
              />
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}
