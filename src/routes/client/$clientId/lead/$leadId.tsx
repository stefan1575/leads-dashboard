import {
  Link,
  createFileRoute,
  getRouteApi,
  notFound,
} from '@tanstack/react-router'

import { getLeadConversation } from '#/server/functions/leads'
import { leadTab, tabLabel, tabSearch } from '#/domain/lead'
import { ConversationView, NewBadge, StateBadge } from '#/ui/leads'
import type { LeadState } from '#/domain/lead'

const client = getRouteApi('/client/$clientId')

/** One Lead's conversation; `tab` is the tab of Leads it was opened from, to go back to. */
export const Route = createFileRoute('/client/$clientId/lead/$leadId')({
  validateSearch: (search: Record<string, unknown>): { tab?: LeadState } =>
    tabSearch(leadTab(search.tab)),
  loader: ({ params }) => {
    const leadId = Number(params.leadId)
    if (!Number.isInteger(leadId)) throw notFound()
    return getLeadConversation({
      data: { clientId: Number(params.clientId), leadId },
    })
  },
  component: LeadPage,
  notFoundComponent: () => (
    <p className="text-sm text-neutral-600">
      This client has no such Lead in the last 30 days.
    </p>
  ),
})

function LeadPage() {
  const summary = client.useLoaderData()
  const conversation = Route.useLoaderData()
  const { tab } = Route.useSearch()
  const { lead } = conversation
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          to="/client/$clientId"
          params={{ clientId: String(summary.id) }}
          search={tabSearch(tab ?? 'all')}
          className="text-sm text-neutral-600 underline"
        >
          ← {tabLabel(tab ?? 'all')} Leads
        </Link>
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
          {lead.name ?? lead.number}
          <StateBadge state={lead.state} />
          {lead.isNew ? <NewBadge /> : null}
        </h1>
        <p className="text-sm text-neutral-600">
          <span className="tabular-nums">{lead.number}</span> ·{' '}
          {lead.firstInAt === null
            ? `${summary.name} first called or texted them through ${lead.source} on ${longDate(lead.firstAt)}`
            : `first reached ${summary.name} through ${lead.source} on ${longDate(lead.firstInAt)}`}
          . Every call and text between them, oldest first.
        </p>
      </div>
      <ConversationView conversation={conversation} client={summary.name} />
    </div>
  )
}

const longDate = (at: string): string =>
  new Date(at).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
