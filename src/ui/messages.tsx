import type { ReactNode } from 'react'
import type { ListedMessage } from '../domain/message.ts'
import type { MessagePage } from '../server/functions/clients.ts'

/** A message list's search: which page, left out for the first. */
export interface PageSearch {
  page?: number
}

/** Reads a message list's search from the URL. Anything but a whole page number above 1 is the first page. */
export function pageSearch(search: Record<string, unknown>): PageSearch {
  const page = Number(search['page'])
  return Number.isSafeInteger(page) && page > 1 ? { page } : {}
}

/** The page number a message list's search asks for. */
export function pageOf(search: PageSearch): number {
  return search.page ?? 1
}

/** Draws a link to another page of the same list: its number, and the words to show. */
export type PageLink = (number: number, label: string) => ReactNode

const when = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

function length(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes)}:${String(seconds % 60).padStart(2, '0')}`
}

function what(message: ListedMessage): string {
  if (message.kind === 'text') return message.body
  return message.status === 'answered'
    ? `Answered, ${length(message.durationSeconds)}`
    : 'Missed'
}

/** Calls and texts, newest first, each with its company, who it was with and what happened, with links to newer and older pages. */
export function MessagesTable({
  page,
  linkTo,
}: {
  page: MessagePage
  linkTo: PageLink
}) {
  return (
    <>
      <table className="w-full border-collapse bg-white text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-neutral-500">
            <th className="px-3 py-2 font-medium">When (UTC)</th>
            <th className="px-3 py-2 font-medium">Company</th>
            <th className="px-3 py-2 font-medium">Type</th>
            <th className="px-3 py-2 font-medium">Person</th>
            <th className="px-3 py-2 font-medium">Tracking number</th>
            <th className="px-3 py-2 font-medium">What happened</th>
          </tr>
        </thead>
        <tbody>
          {page.messages.map((message) => (
            <tr key={message.id} className="border-b border-neutral-100">
              <td className="px-3 py-2 whitespace-nowrap">
                {when.format(new Date(message.at))}
              </td>
              <td className="px-3 py-2">
                {message.companyName ?? message.companyId}
              </td>
              <td className="px-3 py-2 whitespace-nowrap">
                {message.direction === 'inbound' ? 'Incoming' : 'Outgoing'}{' '}
                {message.kind}
              </td>
              <td className="px-3 py-2">
                {message.customerName && (
                  <span className="block">{message.customerName}</span>
                )}
                <span className="font-mono text-xs text-neutral-600">
                  {message.customerNumber}
                </span>
              </td>
              <td className="px-3 py-2 font-mono text-xs text-neutral-600">
                {message.trackingNumber}
              </td>
              <td className="max-w-sm px-3 py-2 text-neutral-700">
                {what(message)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {page.pages > 1 && (
        <nav
          aria-label="Pages"
          className="mt-2 flex items-center gap-4 text-sm text-neutral-600"
        >
          {page.number > 1 && linkTo(page.number - 1, 'Newer')}
          <span>
            Page {page.number} of {page.pages}
          </span>
          {page.number < page.pages && linkTo(page.number + 1, 'Older')}
        </nav>
      )}
    </>
  )
}

/** "12 calls and texts", "1 call or text". */
export function countOf(total: number): string {
  return total === 1 ? '1 call or text' : `${String(total)} calls and texts`
}
