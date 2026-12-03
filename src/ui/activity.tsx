import { useState } from 'react'

import { byDay } from '#/domain/activity'
import { recordingUrl } from '#/domain/recording'
import { Pager, howMany, length } from '#/ui/messages'
import type { MessageItem, Messages } from '#/server/functions/clients'
import type { PageLink } from '#/ui/messages'

const dayHeading = (when: Date): string =>
  when.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

const timeOfDay = (when: Date): string =>
  when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

const what = (message: MessageItem): string =>
  `${message.direction === 'inbound' ? 'In' : 'Out'} ${message.kind}`

/** What a call or text came to: a text's words, or whether a call was answered and how long it lasted. */
function Detail({ message }: { message: MessageItem }) {
  if (message.kind === 'text')
    return <span className="whitespace-pre-wrap">“{message.body ?? ''}”</span>
  const status = message.status === 'answered' ? 'Answered' : 'Missed'
  return message.durationSeconds === null ? (
    <>{status}</>
  ) : (
    <>
      {status} · {length(message.durationSeconds)}
    </>
  )
}

/** One call or text, and for a call with a recording, its player when opened. */
function Row({ message }: { message: MessageItem }) {
  const [open, setOpen] = useState(false)
  const who = message.contactName ?? message.contactNumber
  return (
    <>
      <tr className="border-b border-neutral-100 align-top last:border-0">
        <td className="px-3 py-2 tabular-nums text-neutral-700">
          {timeOfDay(new Date(message.occurredAt))}
        </td>
        <td className="px-3 py-2">{what(message)}</td>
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
        <td className="break-words px-3 py-2 text-neutral-700">
          <Detail message={message} />
        </td>
        <td className="px-3 py-2 text-right">
          {message.recording === 'copied' ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? 'Close' : 'Play'} the recording of the call with ${who}`}
              className="rounded border border-neutral-300 px-2 py-0.5 text-xs text-neutral-700 hover:bg-neutral-100"
              onClick={() => {
                setOpen(!open)
              }}
            >
              {open ? 'Close' : 'Play recording'}
            </button>
          ) : message.recording === 'gone' ? (
            <span className="text-xs text-neutral-500">
              The call tracker no longer has its recording
            </span>
          ) : message.recording === 'waiting' ? (
            <span className="text-xs text-neutral-500">
              Recording not copied yet
            </span>
          ) : null}
        </td>
      </tr>
      {open ? (
        <tr className="border-b border-neutral-100 bg-neutral-50">
          <td colSpan={6} className="px-3 py-3">
            <audio
              controls
              autoPlay
              preload="auto"
              src={recordingUrl(message.id)}
              aria-label={`Recording of the call with ${who}`}
              className="w-full"
            />
          </td>
        </tr>
      ) : null}
    </>
  )
}

/** One page of a client's calls and texts, newest first, under a heading per day. */
export function ActivityList({
  list,
  pageLink,
}: {
  list: Messages
  pageLink: PageLink
}) {
  const pager = <Pager list={list} pageLink={pageLink} />
  if (list.messages.length === 0)
    return (
      <div className="space-y-2">
        <p className="text-sm text-neutral-600">
          No calls or texts in the last 30 days.
        </p>
        {pager}
      </div>
    )
  return (
    <div className="space-y-6">
      <p className="text-sm text-neutral-600">
        {howMany({ ...list, shown: list.messages.length })}
      </p>
      {byDay(list.messages, dayHeading).map(({ day, items }) => (
        <section key={day} aria-label={day} className="space-y-2">
          <h2 className="text-sm font-semibold text-neutral-800">{day}</h2>
          {/* The fixed columns take 49rem; Detail keeps at least 16rem, and the table scrolls sideways when that doesn't fit. */}
          <div className="overflow-x-auto rounded shadow-sm">
            <table className="w-full min-w-[65rem] table-fixed border-collapse bg-white text-left text-sm">
              <colgroup>
                <col className="w-24" />
                <col className="w-24" />
                <col className="w-48" />
                <col className="w-44" />
                <col />
                <col className="w-56" />
              </colgroup>
              <thead className="sr-only">
                <tr>
                  <th>When</th>
                  <th>What</th>
                  <th>Person</th>
                  <th>Source</th>
                  <th>Detail</th>
                  <th>Recording</th>
                </tr>
              </thead>
              <tbody>
                {items.map((message) => (
                  <Row key={message.id} message={message} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {pager}
    </div>
  )
}
