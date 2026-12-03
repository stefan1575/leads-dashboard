import { Link, createFileRoute, getRouteApi } from '@tanstack/react-router'

import { listClientMessages } from '#/server/functions/clients'
import { MessagesTable } from '#/ui/messages'

const client = getRouteApi('/client/$clientId')

export const Route = createFileRoute('/client/$clientId/')({
  loader: ({ params }) =>
    listClientMessages({ data: { id: Number(params.clientId) } }),
  component: Overview,
})

function Overview() {
  const summary = client.useLoaderData()
  const { total, messages } = Route.useLoaderData()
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
      <MessagesTable total={total} messages={messages} showCompany={false} />
    </div>
  )
}
