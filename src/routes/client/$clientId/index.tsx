import { Link, createFileRoute, getRouteApi } from '@tanstack/react-router'

import { getClientAnalytics, listClientLeads } from '#/server/functions/leads'
import { pageNumber } from '#/domain/client'
import { leadTab, tabSearch } from '#/domain/lead'
import { AnalyticsView } from '#/ui/analytics'
import { LeadsList, tabLook } from '#/ui/leads'
import type { LeadState } from '#/domain/lead'

const client = getRouteApi('/client/$clientId')

/** Which tab and page of Leads, each left out when it is the first. */
const leadsSearch = (
  search: Record<string, unknown>,
): { tab?: LeadState; page?: number } => ({
  ...tabSearch(leadTab(search.tab)),
  ...(search.page === undefined ? {} : { page: pageNumber(search.page) }),
})

/** A client opens on its Leads: one row per person, by state. */
export const Route = createFileRoute('/client/$clientId/')({
  validateSearch: leadsSearch,
  loaderDeps: ({ search }) => ({
    tab: leadTab(search.tab),
    page: pageNumber(search.page),
  }),
  loader: async ({ params, deps }) => {
    const id = Number(params.clientId)
    const [list, analytics] = await Promise.all([
      listClientLeads({ data: { id, tab: deps.tab, page: deps.page } }),
      getClientAnalytics({ data: { id } }),
    ])
    return { list, analytics }
  },
  component: LeadsPage,
})

function LeadsPage() {
  const summary = client.useLoaderData()
  const { list, analytics } = Route.useLoaderData()
  const clientId = String(summary.id)
  const tab = tabSearch(list.tab)
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Leads</h1>
        <p className="text-sm text-neutral-600">
          Everyone who called or texted {summary.name} in the last 30 days, one
          row per person, latest first. Pick one to see their conversation.
        </p>
      </div>
      <AnalyticsView analytics={analytics} />
      <LeadsList
        list={list}
        tabLink={(to, label) => (
          <Link
            to="/client/$clientId"
            params={{ clientId }}
            // The shown tab's link keeps its page, so it is current on every page of it.
            search={
              to === list.tab && list.page > 1
                ? { ...tabSearch(to), page: list.page }
                : tabSearch(to)
            }
            activeOptions={{ exact: true, includeSearch: true }}
            activeProps={{ className: tabLook(true) }}
            inactiveProps={{ className: tabLook(false) }}
          >
            {label}
          </Link>
        )}
        leadLink={(lead, label) => (
          <Link
            to="/client/$clientId/lead/$leadId"
            params={{ clientId, leadId: String(lead.id) }}
            search={tab}
            className="font-medium underline-offset-2 hover:underline"
          >
            {label}
          </Link>
        )}
        pageLink={(page, label) => (
          <Link
            to="/client/$clientId"
            params={{ clientId }}
            search={{ ...tab, page }}
            className="underline"
          >
            {label}
          </Link>
        )}
      />
    </div>
  )
}
