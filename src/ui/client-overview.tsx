import { Link } from '@tanstack/react-router'
import type { ClientSummary } from '../domain/client.ts'
import type { MessagePage } from '../server/functions/clients.ts'
import { MessagesTable, countOf } from './messages.tsx'
import type { PageLink } from './messages.tsx'

/** A client's first page: its companies and its calls and texts, newest first. */
export function ClientOverview({
  client,
  page,
  linkTo,
}: {
  client: ClientSummary | null
  page: MessagePage
  linkTo: PageLink
}) {
  if (!client)
    return (
      <>
        <h1 className="mb-1 text-xl font-semibold">No such client</h1>
        <p className="text-neutral-600">
          This agency has no client here. Pick one in the switcher.
        </p>
      </>
    )
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">
        {client.name}
        {!client.active && (
          <span className="ml-2 text-sm font-normal text-neutral-500">
            Inactive
          </span>
        )}
      </h1>
      <p className="mb-4 text-sm text-neutral-600">
        {client.companies.length > 0 ? (
          <>Call tracker companies: {client.companies.join(', ')}.</>
        ) : (
          <>
            No call tracker company is linked yet. Link one on the{' '}
            <Link to="/call-tracker" className="underline">
              Call tracker
            </Link>{' '}
            page.
          </>
        )}
      </p>
      {page.total === 0 ? (
        <p className="text-neutral-600">No calls or texts yet.</p>
      ) : (
        <>
          <h2 className="mb-2 font-medium">{countOf(page.total)}</h2>
          <MessagesTable page={page} linkTo={linkTo} />
        </>
      )}
    </>
  )
}
