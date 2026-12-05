import { Link } from '@tanstack/react-router'
import type { MessagePage } from '../server/functions/clients.ts'
import { MessagesTable, countOf } from './messages.tsx'
import type { PageLink } from './messages.tsx'

/** The calls and texts whose company has no client yet. */
export function UnassignedPage({
  page,
  linkTo,
}: {
  page: MessagePage
  linkTo: PageLink
}) {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Unassigned</h1>
      {page.total === 0 ? (
        <p className="text-neutral-600">
          Every call and text belongs to a client.
        </p>
      ) : (
        <>
          <p className="mb-4 max-w-2xl text-sm text-neutral-600">
            {countOf(page.total)} belong to no client yet. Link their company to
            a client on the{' '}
            <Link to="/call-tracker" className="underline">
              Call tracker
            </Link>{' '}
            page and they become that client’s.
          </p>
          <MessagesTable page={page} linkTo={linkTo} />
        </>
      )}
    </>
  )
}
