import { Link, createFileRoute } from '@tanstack/react-router'

import { listUnassigned } from '#/server/functions/clients'
import { pageNumber } from '#/domain/client'
import { MessagesTable, pageSearch } from '#/ui/messages'
import type { PageLink } from '#/ui/messages'

export const Route = createFileRoute('/unassigned')({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: pageNumber(search.page) }),
  loader: ({ deps }) => listUnassigned({ data: { page: deps.page } }),
  component: Unassigned,
})

function Unassigned() {
  const { companies, ...list } = Route.useLoaderData()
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
      <MessagesTable list={list} showCompany pageLink={pageLink} />
    </div>
  )
}

const pageLink: PageLink = (page, label) => (
  <Link to="/unassigned" search={{ page }} className="underline">
    {label}
  </Link>
)
