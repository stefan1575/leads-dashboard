import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import {
  listClientLeads,
  readLeadConversation,
} from '../../../../server/functions/leads.ts'
import { ClientLeads, leadsSearch } from '../../../../ui/leads.tsx'

const staffRoute = getRouteApi('/_staff')

// A client opens on its Leads.
export const Route = createFileRoute('/_staff/clients/$clientId/')({
  validateSearch: leadsSearch,
  loaderDeps: ({ search }) => ({ lead: search.lead }),
  loader: async ({ params, deps }) => {
    const [leads, conversation] = await Promise.all([
      listClientLeads({ data: { clientId: params.clientId } }),
      deps.lead === undefined
        ? null
        : readLeadConversation({
            data: { clientId: params.clientId, leadId: deps.lead },
          }),
    ])
    return { leads, conversation }
  },
  component: LeadsPage,
})

function LeadsPage() {
  const { leads, conversation } = Route.useLoaderData()
  const search = Route.useSearch()
  const { clientId } = Route.useParams()
  const client = staffRoute.useLoaderData().find((each) => each.id === clientId)
  return (
    <ClientLeads
      client={client ?? null}
      leads={leads}
      search={search}
      conversation={conversation}
    />
  )
}
