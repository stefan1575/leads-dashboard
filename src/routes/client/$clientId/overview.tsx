import { Link, createFileRoute, getRouteApi } from '@tanstack/react-router'

import { listClientMessages } from '#/server/functions/clients'
import { pageNumber } from '#/domain/client'
import { MessagesTable, pageSearch } from '#/ui/messages'

const client = getRouteApi('/client/$clientId')

export const Route = createFileRoute('/client/$clientId/overview')({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: pageNumber(search.page) }),
  loader: ({ params, deps }) =>
    listClientMessages({
      data: { id: Number(params.clientId), page: deps.page },
    }),
  component: Overview,
})

function Overview() {
  const summary = client.useLoaderData()
  const list = Route.useLoaderData()
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-3 text-2xl font-semibold">
          {summary.name}
          {summary.active ? null : (
            <span className="rounded bg-neutral-200 px-2 py-0.5 text-xs font-medium uppercase text-neutral-700">
              Inactive
            </span>
          )}
        </h1>
        <p className="text-sm text-neutral-600">
          {summary.companyNames.length === 0 ? (
            <>
              No call tracker company is linked yet; link one on the{' '}
              <Link to="/call-tracker" className="underline">
                Call tracker
              </Link>{' '}
              page.
            </>
          ) : (
            `Its calls and texts come from ${summary.companyNames.join(', ')} at the call tracker.`
          )}
        </p>
      </div>
      <MessagesTable
        list={list}
        showCompany={false}
        pageLink={(page, label) => (
          <Link
            to="/client/$clientId/overview"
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
