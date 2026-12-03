import { pageNumber, pagerLinks } from '#/domain/client'
import type { ReactNode } from 'react'

import type { Messages } from '#/server/functions/clients'

export const length = (seconds: number | null): string =>
  seconds === null
    ? ''
    : `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`

/** A list's search: which page, left out for the first. */
export const pageSearch = (
  search: Record<string, unknown>,
): { page?: number } =>
  search.page === undefined ? {} : { page: pageNumber(search.page) }

/** A link to another page of the list, labelled with what is passed. */
export type PageLink = (page: number, label: string) => ReactNode

/** Which calls and texts a page shows, of how many. */
export function howMany({
  total,
  page,
  pageSize,
  shown,
}: {
  total: number
  page: number
  pageSize: number
  shown: number
}): string {
  const first = (page - 1) * pageSize + 1
  const last = first + shown - 1
  return total > pageSize
    ? `Calls and texts ${String(first)} to ${String(last)} of ${String(total)}, newest first.`
    : `${String(total)} ${total === 1 ? 'call or text' : 'calls and texts'}.`
}

/** Links to the pages either side of this one, when there are any. */
export function Pager({
  list: { total, page, pageSize },
  pageLink,
}: {
  list: Pick<Messages, 'total' | 'page' | 'pageSize'>
  pageLink: PageLink
}) {
  const { newer, next } = pagerLinks(total, page, pageSize)
  if (newer === null && next === null) return null
  return (
    <nav aria-label="Pages of calls and texts" className="flex gap-4 text-sm">
      {newer === null ? null : pageLink(newer, 'Newer')}
      {next === null ? null : pageLink(next, 'Next')}
    </nav>
  )
}

/** One page of calls and texts, newest first, with how many there are in all and links to the pages either side. */
export function MessagesTable({
  list: { total, page, pageSize, messages },
  showCompany,
  pageLink,
}: {
  list: Messages
  showCompany: boolean
  pageLink: PageLink
}) {
  const pager = <Pager list={{ total, page, pageSize }} pageLink={pageLink} />
  if (messages.length === 0)
    return (
      <div className="space-y-2">
        <p className="text-sm text-neutral-600">No calls or texts.</p>
        {pager}
      </div>
    )
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-600">
        {howMany({ total, page, pageSize, shown: messages.length })}
      </p>
      <table className="w-full table-fixed border-collapse rounded bg-white text-left text-sm shadow-sm">
        <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
          <tr>
            <th className="w-44 px-3 py-2 font-medium">When</th>
            <th className="w-28 px-3 py-2 font-medium">What</th>
            <th className="w-48 px-3 py-2 font-medium">Person</th>
            <th className="w-44 px-3 py-2 font-medium">Source</th>
            {showCompany ? (
              <th className="w-52 px-3 py-2 font-medium">Company</th>
            ) : null}
            <th className="px-3 py-2 font-medium">Detail</th>
          </tr>
        </thead>
        <tbody>
          {messages.map((message) => (
            <tr
              key={message.id}
              className="border-b border-neutral-100 align-top last:border-0"
            >
              <td className="px-3 py-2 tabular-nums text-neutral-700">
                {new Date(message.occurredAt).toLocaleString()}
              </td>
              <td className="px-3 py-2">
                {message.direction === 'inbound' ? 'In' : 'Out'} {message.kind}
              </td>
              <td className="truncate px-3 py-2">
                <span className="tabular-nums">{message.contactNumber}</span>
                {message.contactName === null ? null : (
                  <span className="block truncate text-xs text-neutral-500">
                    {message.contactName}
                  </span>
                )}
              </td>
              <td className="truncate px-3 py-2 text-neutral-700">
                {message.source}
              </td>
              {showCompany ? (
                <td className="truncate px-3 py-2 text-neutral-700">
                  {message.companyName}
                </td>
              ) : null}
              <td className="truncate px-3 py-2 text-neutral-700">
                {message.kind === 'text'
                  ? `“${message.body ?? ''}”`
                  : message.status === 'answered'
                    ? `Answered · ${length(message.durationSeconds)}`
                    : 'Missed'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {pager}
    </div>
  )
}
