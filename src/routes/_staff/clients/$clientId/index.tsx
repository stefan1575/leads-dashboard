import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { listClientMessages } from '../../../../server/functions/clients.ts'
import { ClientOverview } from '../../../../ui/client-overview.tsx'

const staffRoute = getRouteApi('/_staff')

export const Route = createFileRoute('/_staff/clients/$clientId/')({
  loader: ({ params }) =>
    listClientMessages({ data: { clientId: params.clientId } }),
  component: Overview,
})

function Overview() {
  const page = Route.useLoaderData()
  const { clientId } = Route.useParams()
  const client = staffRoute.useLoaderData().find((each) => each.id === clientId)
  return <ClientOverview client={client ?? null} page={page} />
}
