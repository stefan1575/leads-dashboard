// The pieces a client's Setup and the Global page share: a save's outcome, a labelled field, History, and
// the list of recipients with its controls.
import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  changeLabel,
  changedRecipient,
  kindLabels,
  messageKinds,
  reachByLabel,
  shownValue,
} from '../domain/setup.ts'
import type {
  MessageKind,
  ReachBy,
  Recipient,
  RecipientChange,
  RecipientFields,
  SetupChange,
} from '../domain/setup.ts'
import type { Changed } from '../server/functions/clients.ts'
import { useAction } from './action.ts'
import { useHydrated } from './hydrated.ts'

const when = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

export const input =
  'w-full rounded border border-neutral-300 px-2 py-1 text-sm disabled:bg-neutral-50'
export const saveButton =
  'rounded bg-neutral-900 px-4 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50'
export const rowButton =
  'rounded border border-neutral-300 px-3 py-1 hover:bg-neutral-100 disabled:opacity-50'
export const table =
  'w-full max-w-6xl border-collapse bg-white text-left text-sm'
export const headRow = 'border-b border-neutral-200 text-neutral-500'
export const headCell = 'px-3 py-2 font-medium'
export const cell = 'px-3 py-2'

/** What a save came to, shown beside its button. */
export function Outcome({
  refused,
  failed,
}: {
  refused: string | null
  failed: boolean
}) {
  if (refused)
    return (
      <p role="alert" className="text-sm text-red-700">
        {refused}
      </p>
    )
  if (failed)
    return (
      <p role="alert" className="text-sm text-red-700">
        Couldn’t reach Leads Dashboard to save that. Try again.
      </p>
    )
  return null
}

/** A save that can be refused: whether it runs, and why it was refused or failed. */
export function useSave<Args extends unknown[]>(
  run: (...args: Args) => Promise<Changed>,
  saved?: () => void,
) {
  const [refused, setRefused] = useState<string | null>(null)
  const action = useAction(run, (result) => {
    setRefused(result.done ? null : result.refusedBecause)
    if (result.done) saved?.()
  })
  return { ...action, refused }
}

export function Field({
  label,
  id,
  children,
}: {
  label: string
  id: string
  children: ReactNode
}) {
  return (
    <div className="grid grid-cols-[10rem_1fr] items-start gap-3">
      <label htmlFor={id} className="pt-1 text-sm text-neutral-600">
        {label}
      </label>
      {children}
    </div>
  )
}

/** Every change, newest first, with who, when, before and after. */
export function HistoryTable({ history }: { history: SetupChange[] }) {
  return (
    <section aria-labelledby="history-heading">
      <h2 id="history-heading" className="mb-2 font-medium">
        History
      </h2>
      {history.length === 0 ? (
        <p className="text-neutral-600">No changes yet.</p>
      ) : (
        <table aria-labelledby="history-heading" className={table}>
          <thead>
            <tr className={headRow}>
              <th className={headCell}>When</th>
              <th className={headCell}>Who</th>
              <th className={headCell}>What</th>
              <th className={headCell}>Before</th>
              <th className={headCell}>After</th>
            </tr>
          </thead>
          <tbody>
            {history.map((change) => (
              <tr key={change.id} className="border-b border-neutral-100">
                <td className={`${cell} whitespace-nowrap text-neutral-600`}>
                  {when.format(new Date(change.at))}
                </td>
                <td className={cell}>{change.byEmail}</td>
                <td className={cell}>{changeLabel(change)}</td>
                <td className={`${cell} text-neutral-600`}>
                  {shownValue(change.field, change.before)}
                </td>
                <td className={cell}>
                  {shownValue(change.field, change.after)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** The kinds of message a recipient gets, as the page says them. */
export function kindsLabel(kinds: readonly MessageKind[]): string {
  return kinds.map((kind) => kindLabels[kind]).join(', ')
}

/** The controls for a recipient's fields, for a row or for adding one. */
function RecipientInputs({
  value,
  onEdit,
  label,
  disabled,
}: {
  value: RecipientFields
  onEdit: (value: RecipientFields) => void
  /** Names the controls for a person using a screen reader: whose they are. */
  label: string
  disabled: boolean
}) {
  return (
    <>
      <td className={cell}>
        <input
          aria-label={`Name of ${label}`}
          required
          maxLength={200}
          disabled={disabled}
          value={value.name}
          onChange={(event) => {
            onEdit({ ...value, name: event.target.value })
          }}
          className={input}
        />
      </td>
      <td className={cell}>
        <select
          aria-label={`How ${label} gets messages`}
          disabled={disabled}
          value={value.reachBy}
          onChange={(event) => {
            onEdit({
              ...value,
              reachBy: event.target.value === 'text' ? 'text' : 'email',
            })
          }}
          className={input}
        >
          {(['email', 'text'] as const satisfies readonly ReachBy[]).map(
            (reachBy) => (
              <option key={reachBy} value={reachBy}>
                {reachByLabel(reachBy)}
              </option>
            ),
          )}
        </select>
      </td>
      <td className={cell}>
        <input
          aria-label={`Address of ${label}`}
          required
          maxLength={320}
          disabled={disabled}
          placeholder={
            value.reachBy === 'email' ? 'name@example.com' : '+15550100100'
          }
          value={value.address}
          onChange={(event) => {
            onEdit({ ...value, address: event.target.value })
          }}
          className={input}
        />
      </td>
      <td className={cell}>
        <fieldset className="flex flex-col gap-0.5">
          <legend className="sr-only">Messages {label} gets</legend>
          {messageKinds.map((kind) => (
            <label key={kind} className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                disabled={disabled}
                checked={value.kinds.includes(kind)}
                onChange={(event) => {
                  onEdit({
                    ...value,
                    kinds: event.target.checked
                      ? [...value.kinds, kind]
                      : value.kinds.filter((each) => each !== kind),
                  })
                }}
              />
              {kindLabels[kind]}
            </label>
          ))}
        </fieldset>
      </td>
    </>
  )
}

type OnRecipients = (changes: RecipientChange[]) => Promise<Changed>

function RecipientRow({
  recipient,
  onChange,
}: {
  recipient: Recipient
  onChange: OnRecipients
}) {
  const hydrated = useHydrated()
  const [draft, setDraft] = useState<RecipientFields>(recipient)
  const save = useSave(onChange)
  const name = recipient.name
  return (
    <tr className="border-b border-neutral-100 align-top">
      <RecipientInputs
        value={draft}
        onEdit={setDraft}
        label={name}
        disabled={!hydrated}
      />
      <td className={cell}>
        {recipient.enabled ? (
          'On'
        ) : (
          <span className="text-neutral-500">Off</span>
        )}
      </td>
      <td className={`${cell} text-right whitespace-nowrap`}>
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            aria-label={`Save ${name}`}
            disabled={!hydrated || save.pending}
            className={rowButton}
            onClick={() => {
              save.start([
                {
                  id: recipient.id,
                  change: changedRecipient(recipient, draft),
                },
              ])
            }}
          >
            Save
          </button>
          <button
            type="button"
            aria-label={`${recipient.enabled ? 'Switch off' : 'Switch on'} ${name}`}
            disabled={!hydrated || save.pending}
            className={rowButton}
            onClick={() => {
              save.start([
                { id: recipient.id, change: { enabled: !recipient.enabled } },
              ])
            }}
          >
            {recipient.enabled ? 'Switch off' : 'Switch on'}
          </button>
          <button
            type="button"
            aria-label={`Remove ${name}`}
            disabled={!hydrated || save.pending}
            className={rowButton}
            onClick={() => {
              save.start([{ remove: recipient.id }])
            }}
          >
            Remove
          </button>
        </div>
        <Outcome refused={save.refused} failed={save.failed} />
      </td>
    </tr>
  )
}

const blank: RecipientFields = {
  name: '',
  reachBy: 'email',
  address: '',
  kinds: [...messageKinds],
  enabled: true,
}

/** Who gets messages: each with how, which kinds and on or off; and adding one. Nothing is sent from here. */
export function RecipientsEditor({
  recipients,
  onChange,
  addLabel,
}: {
  recipients: Recipient[]
  onChange: OnRecipients
  /** The add button's name, such as “Add recipient”. */
  addLabel: string
}) {
  const hydrated = useHydrated()
  const [draft, setDraft] = useState<RecipientFields>(blank)
  const adding = useSave(onChange, () => {
    setDraft(blank)
  })
  return (
    <form
      aria-label={addLabel}
      onSubmit={(event) => {
        event.preventDefault()
        adding.start([{ add: draft }])
      }}
    >
      <table className={table}>
        <thead>
          <tr className={headRow}>
            <th className={headCell}>Name</th>
            <th className={headCell}>By</th>
            <th className={headCell}>Address</th>
            <th className={headCell}>Gets</th>
            <th className={headCell}>Status</th>
            <th className={headCell}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {recipients.map((recipient) => (
            <RecipientRow
              key={JSON.stringify(recipient)}
              recipient={recipient}
              onChange={onChange}
            />
          ))}
          <tr className="align-top">
            <RecipientInputs
              value={draft}
              onEdit={setDraft}
              label="the new recipient"
              disabled={!hydrated}
            />
            <td className={cell} />
            <td className={`${cell} text-right`}>
              <button
                type="submit"
                disabled={!hydrated || adding.pending}
                className={`${saveButton} whitespace-nowrap`}
              >
                {addLabel}
              </button>
              <Outcome refused={adding.refused} failed={adding.failed} />
            </td>
          </tr>
        </tbody>
      </table>
    </form>
  )
}
