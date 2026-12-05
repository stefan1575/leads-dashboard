import { Link, createFileRoute, getRouteApi } from '@tanstack/react-router'
import { listClientMessages } from '../../../../server/functions/clients.ts'
import { ClientOverview } from '../../../../ui/client-overview.tsx'
import { pageOf, pageSearch } from '../../../../ui/messages.tsx'

const staffRoute = getRouteApi('/_staff')

export const Route = createFileRoute('/_staff/clients/$clientId/overview')({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: pageOf(search) }),
  loader: ({ params, deps }) =>
    listClientMessages({
      data: { clientId: params.clientId, page: deps.page },
    }),
  component: Overview,
})

function Overview() {
  const page = Route.useLoaderData()
  const { clientId } = Route.useParams()
  const client = staffRoute.useLoaderData().find((each) => each.id === clientId)
  return (
    <ClientOverview
      client={client ?? null}
      page={page}
      linkTo={(number, label) => (
        <Link
          to="/clients/$clientId/overview"
          params={{ clientId }}
          search={number > 1 ? { page: number } : {}}
          className="underline"
        >
          {label}
        </Link>
      )}
    />
  )
}
