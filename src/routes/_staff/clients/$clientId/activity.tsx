import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { listClientActivity } from '../../../../server/functions/activity.ts'
import { ClientActivity } from '../../../../ui/activity.tsx'

const staffRoute = getRouteApi('/_staff')

export const Route = createFileRoute('/_staff/clients/$clientId/activity')({
  loader: ({ params }) =>
    listClientActivity({ data: { clientId: params.clientId } }),
  component: Activity,
})

function Activity() {
  const activity = Route.useLoaderData()
  const { clientId } = Route.useParams()
  const client = staffRoute.useLoaderData().find((each) => each.id === clientId)
  return <ClientActivity client={client ?? null} activity={activity} />
}
