// Who gets a client's messages: its own recipients, and the Global ones, who
// get every client's and can be switched off for one client. The same list
// editor serves a client's Setup page and the Global page. A record only: the
// app sends nothing to anyone.

import { useState } from 'react'

import {
  changedParts,
  channels,
  messageKinds,
  readRecipient,
  recipientFields,
} from '#/domain/setup'
import {
  addClientRecipient,
  removeClientRecipient,
  saveClientRecipient,
  setClientGlobalOn,
  switchClientRecipient,
} from '#/server/functions/setup'
import { Problem, input, saveButton, smallButton, useSave } from '#/ui/setup'
import type {
  Channel,
  Recipient,
  RecipientField,
  TypedRecipient,
} from '#/domain/setup'
import type { GlobalRecipient, SavedRecipient } from '#/server/functions/setup'

const blank: TypedRecipient = {
  name: '',
  channel: 'Email',
  address: '',
  kinds: [...messageKinds],
}

const typedOf = (recipient: Recipient): TypedRecipient => ({
  name: recipient.name,
  channel: recipient.channel,
  address: recipient.address,
  kinds: recipient.kinds,
})

/** A recipient as saved, without its id. */
const plain = (recipient: SavedRecipient): Recipient => ({
  name: recipient.name,
  channel: recipient.channel,
  address: recipient.address,
  kinds: recipient.kinds,
  on: recipient.on,
})

const how = (recipient: { channel: Channel; address: string }): string =>
  `${recipient.channel === 'Email' ? 'Email to' : 'Text to'} ${recipient.address}`

/** The parts of a recipient that are typed: a name, how, the address or number, and which kinds of message. */
function RecipientFields({
  typed,
  onChange,
}: {
  typed: TypedRecipient
  onChange: (typed: TypedRecipient) => void
}) {
  return (
    <div className="grid grid-cols-[1fr_8rem_1fr] gap-3">
      <label className="space-y-1 text-sm">
        <span className="block font-medium">Name</span>
        <input
          value={typed.name}
          placeholder="e.g. Dana Fairbrook"
          onChange={(event) => {
            onChange({ ...typed, name: event.target.value })
          }}
          className={input}
        />
      </label>
      <label className="space-y-1 text-sm">
        <span className="block font-medium">How</span>
        <select
          value={typed.channel}
          onChange={(event) => {
            const channel = channels.find((c) => c === event.target.value)
            if (channel !== undefined) onChange({ ...typed, channel })
          }}
          className={input}
        >
          {channels.map((channel) => (
            <option key={channel} value={channel}>
              {channel}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-sm">
        <span className="block font-medium">
          {typed.channel === 'Email' ? 'Email address' : 'Phone number'}
        </span>
        <input
          value={typed.address}
          placeholder={
            typed.channel === 'Email'
              ? 'e.g. dana@example.test'
              : 'e.g. (512) 555-0100'
          }
          onChange={(event) => {
            onChange({ ...typed, address: event.target.value })
          }}
          className={input}
        />
      </label>
      <fieldset className="col-span-3 flex flex-wrap items-center gap-4 text-sm">
        <legend className="sr-only">Which messages</legend>
        <span className="font-medium">Which messages:</span>
        {messageKinds.map((kind) => (
          <label key={kind} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={typed.kinds.includes(kind)}
              onChange={(event) => {
                onChange({
                  ...typed,
                  kinds: event.target.checked
                    ? [...typed.kinds, kind]
                    : typed.kinds.filter((k) => k !== kind),
                })
              }}
            />
            {kind}
          </label>
        ))}
      </fieldset>
    </div>
  )
}

/**
 * A list of recipients: a client's own, or, with no client, the Global
 * ones. Each is edited, switched off and removed on its own line, and
 * new ones are added below.
 */
export function Recipients({
  clientId,
  recipients,
}: {
  /** Null for the Global list. */
  clientId: number | null
  recipients: Array<SavedRecipient>
}) {
  const label = clientId === null ? 'Global recipients' : 'Recipients'
  return (
    <div className="space-y-3">
      {recipients.length === 0 ? (
        <p className="text-sm text-neutral-600">
          {clientId === null
            ? 'No Global recipients yet.'
            : 'No recipients of its own yet.'}
        </p>
      ) : (
        <table
          aria-label={label}
          className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm"
        >
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">How</th>
              <th className="px-3 py-2 font-medium">Which messages</th>
              <th className="w-20 px-3 py-2 font-medium">On</th>
              <th className="w-72 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {recipients.map((recipient) => (
              <RecipientLine
                key={recipient.id}
                clientId={clientId}
                recipient={recipient}
              />
            ))}
          </tbody>
        </table>
      )}
      <AddRecipient clientId={clientId} />
    </div>
  )
}

function AddRecipient({ clientId }: { clientId: number | null }) {
  const [typed, setTyped] = useState<TypedRecipient>(blank)
  const saving = useSave<never>()
  const name = clientId === null ? 'New Global recipient' : 'New recipient'
  return (
    <form
      aria-label={name}
      className="space-y-3 rounded border border-neutral-200 bg-white p-4 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault()
        saving.run(
          () => addClientRecipient({ data: { id: clientId, typed } }),
          {
            saved: () => {
              setTyped(blank)
            },
            stale: () => undefined,
          },
        )
      }}
    >
      <p className="text-sm font-medium">{name}</p>
      <RecipientFields typed={typed} onChange={setTyped} />
      <button
        type="submit"
        disabled={saving.busy}
        aria-label={`Add ${name.toLowerCase()}`}
        className={saveButton}
      >
        Add
      </button>
      <Problem problem={saving.problem} />
    </form>
  )
}

/**
 * One recipient, with an editor that saves against what it started from:
 * if someone else changed a part meanwhile, the save is refused and says so,
 * the editor starts from what is saved now, and keeps what was typed of the
 * parts this editor changed.
 */
function RecipientLine({
  clientId,
  recipient,
}: {
  clientId: number | null
  recipient: SavedRecipient
}) {
  const stored = plain(recipient)
  const [editing, setEditing] = useState<{
    from: Recipient
    typed: TypedRecipient
  } | null>(null)
  const saving = useSave<Recipient>()
  const switching = useSave<Recipient>()
  const id = { id: clientId, recipientId: recipient.id }

  if (editing !== null)
    return (
      <tr className="border-b border-neutral-100 align-top last:border-0">
        <td colSpan={5} className="px-3 py-3">
          <form
            aria-label={`Edit ${recipient.name}`}
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              const { from, typed } = editing
              saving.run(
                () => saveClientRecipient({ data: { ...id, from, typed } }),
                {
                  saved: () => {
                    setEditing(null)
                  },
                  stale: (now) => {
                    // A part this editor left as it was follows what is
                    // saved now, so the retry doesn't undo someone else's.
                    const read = readRecipient(typed)
                    const changed =
                      'problem' in read
                        ? null
                        : changedParts<Recipient, RecipientField>(
                            recipientFields,
                            from,
                            read.recipient,
                          )
                    const keep = (field: keyof TypedRecipient) =>
                      changed === null || field in changed
                    setEditing({
                      from: now,
                      typed: {
                        name: keep('name') ? typed.name : now.name,
                        channel: keep('channel') ? typed.channel : now.channel,
                        address: keep('address') ? typed.address : now.address,
                        kinds: keep('kinds') ? typed.kinds : now.kinds,
                      },
                    })
                  },
                },
              )
            }}
          >
            <RecipientFields
              typed={editing.typed}
              onChange={(typed) => {
                setEditing({ ...editing, typed })
              }}
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving.busy}
                className={saveButton}
              >
                Save
              </button>
              <button
                type="button"
                className={smallButton}
                onClick={() => {
                  saving.clear()
                  setEditing(null)
                }}
              >
                Cancel
              </button>
            </div>
            <Problem problem={saving.problem} />
          </form>
        </td>
      </tr>
    )

  return (
    <tr
      className={`border-b border-neutral-100 align-top last:border-0 ${recipient.on ? '' : 'text-neutral-500'}`}
    >
      <td className="px-3 py-2 font-medium">{recipient.name}</td>
      <td className="px-3 py-2">{how(recipient)}</td>
      <td className="px-3 py-2">{recipient.kinds.join(', ')}</td>
      <td className="px-3 py-2">{recipient.on ? 'On' : 'Off'}</td>
      <td className="px-3 py-2">
        <div className="flex justify-end gap-2">
          <button
            type="button"
            aria-label={`Edit ${recipient.name}`}
            className={smallButton}
            onClick={() => {
              saving.clear()
              switching.clear()
              setEditing({ from: stored, typed: typedOf(stored) })
            }}
          >
            Edit
          </button>
          <button
            type="button"
            disabled={switching.busy}
            aria-label={`${recipient.on ? 'Switch off' : 'Switch on'} ${recipient.name}`}
            className={smallButton}
            onClick={() => {
              switching.run(
                () =>
                  switchClientRecipient({
                    data: { ...id, from: stored, on: !recipient.on },
                  }),
                { saved: () => undefined, stale: () => undefined },
              )
            }}
          >
            {recipient.on ? 'Switch off' : 'Switch on'}
          </button>
          <button
            type="button"
            disabled={switching.busy}
            aria-label={`Remove ${recipient.name}`}
            className={smallButton}
            onClick={() => {
              switching.run(
                () => removeClientRecipient({ data: { ...id, from: stored } }),
                { saved: () => undefined, stale: () => undefined },
              )
            }}
          >
            Remove
          </button>
        </div>
        <Problem problem={switching.problem} />
      </td>
    </tr>
  )
}

/**
 * The Global recipients as one client's page shows them: from Global, each
 * with one switch for this client alone. They are edited on the Global page.
 */
export function GlobalHere({
  clientId,
  global,
}: {
  clientId: number
  global: Array<GlobalRecipient>
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">From Global</h3>
      {global.length === 0 ? (
        <p className="text-sm text-neutral-600">
          No Global recipients: those set on the Global page get every
          client&apos;s messages.
        </p>
      ) : (
        <table
          aria-label="From Global"
          className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm"
        >
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">How</th>
              <th className="px-3 py-2 font-medium">Which messages</th>
              <th className="w-56 px-3 py-2 font-medium">For this client</th>
              <th className="w-72 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {global.map((recipient) => (
              <GlobalLine
                key={recipient.id}
                clientId={clientId}
                recipient={recipient}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function GlobalLine({
  clientId,
  recipient,
}: {
  clientId: number
  recipient: GlobalRecipient
}) {
  const saving = useSave<never>()
  const here = !recipient.offHere
  return (
    <tr
      className={`border-b border-neutral-100 align-top last:border-0 ${recipient.on && here ? '' : 'text-neutral-500'}`}
    >
      <td className="px-3 py-2">
        <span className="font-medium">{recipient.name}</span>{' '}
        <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900">
          from Global
        </span>
      </td>
      <td className="px-3 py-2">{how(recipient)}</td>
      <td className="px-3 py-2">{recipient.kinds.join(', ')}</td>
      <td className="px-3 py-2">
        {!recipient.on
          ? 'Off for every client, at Global'
          : here
            ? 'On'
            : 'Off for this client'}
      </td>
      <td className="px-3 py-2 text-right">
        <button
          type="button"
          disabled={saving.busy}
          aria-label={`${here ? 'Switch off' : 'Switch on'} ${recipient.name} for this client`}
          className={smallButton}
          onClick={() => {
            saving.run(
              () =>
                setClientGlobalOn({
                  data: { id: clientId, recipientId: recipient.id, on: !here },
                }),
              { saved: () => undefined, stale: () => undefined },
            )
          }}
        >
          {here ? 'Switch off for this client' : 'Switch on for this client'}
        </button>
        <Problem problem={saving.problem} />
      </td>
    </tr>
  )
}
