import type { MessageItem } from '#/server/functions/clients'

const length = (seconds: number | null): string =>
  seconds === null
    ? ''
    : `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`

/** Calls and texts, newest first, with how many there are in all. */
export function MessagesTable({
  total,
  messages,
  showCompany,
}: {
  total: number
  messages: Array<MessageItem>
  showCompany: boolean
}) {
  if (messages.length === 0)
    return <p className="text-sm text-neutral-600">No calls or texts.</p>
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-600">
        {total > messages.length
          ? `The newest ${String(messages.length)} of ${String(total)} calls and texts.`
          : `${String(total)} ${total === 1 ? 'call or text' : 'calls and texts'}.`}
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
    </div>
  )
}
