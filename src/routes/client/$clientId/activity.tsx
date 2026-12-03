import { Link, createFileRoute, getRouteApi } from '@tanstack/react-router'

import { listClientMessages } from '#/server/functions/clients'
import { pageNumber } from '#/domain/client'
import { ActivityList } from '#/ui/activity'
import { pageSearch } from '#/ui/messages'

const client = getRouteApi('/client/$clientId')

export const Route = createFileRoute('/client/$clientId/activity')({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: pageNumber(search.page) }),
  loader: ({ params, deps }) =>
    listClientMessages({
      data: { id: Number(params.clientId), page: deps.page },
    }),
  component: Activity,
})

function Activity() {
  const summary = client.useLoaderData()
  const list = Route.useLoaderData()
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Activity</h1>
        <p className="text-sm text-neutral-600">
          Every call and text of {summary.name} in the last 30 days, by day,
          newest first. An answered call&apos;s recording plays here.
        </p>
      </div>
      <ActivityList
        list={list}
        pageLink={(page, label) => (
          <Link
            to="/client/$clientId/activity"
            params={{ clientId: String(summary.id) }}
            search={{ page }}
            className="underline"
          >
            {label}
          </Link>
        )}
      />
    </div>
  )
}
