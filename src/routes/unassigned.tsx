import { Link, createFileRoute } from '@tanstack/react-router'

import { listUnassigned } from '#/server/functions/clients'
import { MessagesTable } from '#/ui/messages'

export const Route = createFileRoute('/unassigned')({
  loader: () => listUnassigned(),
  component: Unassigned,
})

function Unassigned() {
  const { total, messages, companies } = Route.useLoaderData()
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Unassigned</h1>
        <p className="text-sm text-neutral-600">
          Calls and texts whose call tracker company is linked to no client.
          They move to the client&apos;s pages as soon as its company is linked
          on the{' '}
          <Link to="/call-tracker" className="underline">
            Call tracker
          </Link>{' '}
          page.
        </p>
      </div>
      {companies.length === 0 ? null : (
        <ul
          aria-label="Companies with no client"
          className="flex flex-wrap gap-2"
        >
          {companies.map((company) => (
            <li
              key={company.id}
              className="rounded border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm"
            >
              <span className="font-medium">{company.name}</span>{' '}
              <span className="text-neutral-600">
                {String(company.calls)} calls · {String(company.texts)} texts
              </span>
            </li>
          ))}
        </ul>
      )}
      <MessagesTable total={total} messages={messages} showCompany />
    </div>
  )
}
