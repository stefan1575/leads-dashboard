import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  changeLabel,
  listOf,
  shownInManyPlaces,
  shownValue,
} from '../domain/setup.ts'
import type {
  ClientDetails,
  ClientSetup,
  NumberSetup,
  SetupChanges,
} from '../domain/setup.ts'
import type { Changed } from '../server/functions/clients.ts'
import { useAction } from './action.ts'
import { useHydrated } from './hydrated.ts'

const when = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

const input =
  'w-full rounded border border-neutral-300 px-2 py-1 text-sm disabled:bg-neutral-50'
const saveButton =
  'rounded bg-neutral-900 px-4 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50'

type OnChange = (changes: SetupChanges) => Promise<Changed>

/** What a save came to, shown beside its button. */
function Outcome({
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

function Field({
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

function DetailsForm({
  details,
  onChange,
}: {
  details: ClientDetails
  onChange: OnChange
}) {
  const hydrated = useHydrated()
  const [draft, setDraft] = useState({
    name: details.name,
    active: details.active,
    trade: details.trade,
    serviceArea: details.serviceArea,
    ownerName: details.ownerName,
    sites: details.sites.join('\n'),
  })
  const [refused, setRefused] = useState<string | null>(null)
  const saving = useAction(onChange, (result) => {
    setRefused(result.done ? null : result.refusedBecause)
  })
  const typed =
    (name: 'name' | 'trade' | 'serviceArea' | 'ownerName' | 'sites') =>
    (event: { target: { value: string } }) => {
      setDraft({ ...draft, [name]: event.target.value })
    }
  return (
    <form
      aria-label="Business details"
      className="flex max-w-2xl flex-col gap-3 rounded border border-neutral-200 bg-white p-4"
      onSubmit={(event) => {
        event.preventDefault()
        saving.start({
          details: {
            name: draft.name,
            active: draft.active,
            trade: draft.trade,
            serviceArea: draft.serviceArea,
            ownerName: draft.ownerName,
            sites: listOf(draft.sites),
          },
        })
      }}
    >
      <Field label="Name" id="setup-name">
        <input
          id="setup-name"
          required
          maxLength={200}
          disabled={!hydrated}
          value={draft.name}
          onChange={typed('name')}
          className={input}
        />
      </Field>
      <Field label="Active" id="setup-active">
        <input
          id="setup-active"
          type="checkbox"
          disabled={!hydrated}
          checked={draft.active}
          onChange={(event) => {
            setDraft({ ...draft, active: event.target.checked })
          }}
          className="mt-1.5 justify-self-start"
        />
      </Field>
      <Field label="Trade" id="setup-trade">
        <input
          id="setup-trade"
          maxLength={200}
          disabled={!hydrated}
          placeholder="Plumbing"
          value={draft.trade}
          onChange={typed('trade')}
          className={input}
        />
      </Field>
      <Field label="Service area" id="setup-service-area">
        <input
          id="setup-service-area"
          maxLength={500}
          disabled={!hydrated}
          value={draft.serviceArea}
          onChange={typed('serviceArea')}
          className={input}
        />
      </Field>
      <Field label="Sites" id="setup-sites">
        <textarea
          id="setup-sites"
          rows={3}
          disabled={!hydrated}
          placeholder="One per line"
          value={draft.sites}
          onChange={typed('sites')}
          className={input}
        />
      </Field>
      <Field label="Owner" id="setup-owner">
        <input
          id="setup-owner"
          maxLength={200}
          disabled={!hydrated}
          value={draft.ownerName}
          onChange={typed('ownerName')}
          className={input}
        />
      </Field>
      <div className="flex items-center gap-3 pl-[10.75rem]">
        <button
          type="submit"
          disabled={!hydrated || saving.pending}
          className={saveButton}
        >
          Save details
        </button>
        <Outcome refused={refused} failed={saving.failed} />
      </div>
    </form>
  )
}

function NumberRow({
  number,
  onChange,
}: {
  number: NumberSetup
  onChange: OnChange
}) {
  const hydrated = useHydrated()
  const [shownWhere, setShownWhere] = useState(number.shownWhere.join('\n'))
  const [ringsTo, setRingsTo] = useState(number.ringsTo)
  const [refused, setRefused] = useState<string | null>(null)
  const saving = useAction(onChange, (result) => {
    setRefused(result.done ? null : result.refusedBecause)
  })
  const id = `number-${number.connectionId}-${number.number}`
  return (
    <tr className="border-b border-neutral-100 align-top">
      <th scope="row" className="px-3 py-2 text-left font-medium">
        {number.number}
        {shownInManyPlaces(number) && (
          <p className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
            Shown in {number.shownWhere.length} places
          </p>
        )}
      </th>
      <td className="px-3 py-2">{number.source}</td>
      <td className="px-3 py-2 text-neutral-700">
        {number.companyName ?? '—'}
      </td>
      <td className="px-3 py-2">
        {number.active ? (
          'Active'
        ) : (
          <span className="text-neutral-500">Inactive</span>
        )}
      </td>
      <td className="px-3 py-2">
        <textarea
          id={`${id}-shown`}
          aria-label={`Where ${number.number} is shown`}
          rows={2}
          disabled={!hydrated}
          placeholder="One place per line"
          value={shownWhere}
          onChange={(event) => {
            setShownWhere(event.target.value)
          }}
          className={input}
        />
      </td>
      <td className="px-3 py-2">
        <input
          id={`${id}-rings`}
          aria-label={`What ${number.number} rings`}
          maxLength={100}
          disabled={!hydrated}
          value={ringsTo}
          onChange={(event) => {
            setRingsTo(event.target.value)
          }}
          className={input}
        />
      </td>
      <td className="px-3 py-2 text-right">
        <button
          type="button"
          aria-label={`Save ${number.number}`}
          disabled={!hydrated || saving.pending}
          className="rounded border border-neutral-300 px-3 py-1 hover:bg-neutral-100 disabled:opacity-50"
          onClick={() => {
            saving.start({
              numbers: [
                {
                  connectionId: number.connectionId,
                  number: number.number,
                  shownWhere: listOf(shownWhere),
                  ringsTo,
                },
              ],
            })
          }}
        >
          Save
        </button>
        <Outcome refused={refused} failed={saving.failed} />
      </td>
    </tr>
  )
}

/** A client's setup: its business details, its numbers, and the history of every change to them. */
export function SetupPage({
  setup,
  onChange,
}: {
  setup: ClientSetup | null
  onChange: OnChange
}) {
  if (!setup)
    return (
      <>
        <h1 className="mb-1 text-xl font-semibold">No such client</h1>
        <p className="text-neutral-600">
          This agency has no client here. Pick one in the switcher.
        </p>
      </>
    )
  // Each save reloads the setup; a new key starts the forms from what was saved.
  const saved = JSON.stringify(setup.details)
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Setup</h1>
      <p className="mb-6 text-sm text-neutral-600">{setup.details.name}</p>

      <section aria-labelledby="details-heading" className="mb-8">
        <h2 id="details-heading" className="mb-2 font-medium">
          Business details
        </h2>
        <DetailsForm key={saved} details={setup.details} onChange={onChange} />
      </section>

      <section aria-labelledby="numbers-heading" className="mb-8">
        <h2 id="numbers-heading" className="mb-1 font-medium">
          Numbers
        </h2>
        <p className="mb-2 text-sm text-neutral-600">
          Every tracking number of the client’s companies, as the call tracker
          lists it. Numbers are added and removed at the call tracker; here you
          note where each is shown and what it rings.
        </p>
        {setup.numbers.length === 0 ? (
          <p className="text-neutral-600">
            No numbers yet. Link a call tracker company to the client on the
            Call tracker page.
          </p>
        ) : (
          <table className="w-full max-w-6xl border-collapse bg-white text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-neutral-500">
                <th className="px-3 py-2 font-medium">Number</th>
                <th className="px-3 py-2 font-medium">Source</th>
                <th className="px-3 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Shown where</th>
                <th className="px-3 py-2 font-medium">Rings to</th>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {setup.numbers.map((number) => (
                <NumberRow
                  key={`${number.connectionId}/${number.number}/${number.shownWhere.join('\n')}/${number.ringsTo}`}
                  number={number}
                  onChange={onChange}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="history-heading">
        <h2 id="history-heading" className="mb-2 font-medium">
          History
        </h2>
        {setup.history.length === 0 ? (
          <p className="text-neutral-600">No changes yet.</p>
        ) : (
          <table
            aria-labelledby="history-heading"
            className="w-full max-w-6xl border-collapse bg-white text-left text-sm"
          >
            <thead>
              <tr className="border-b border-neutral-200 text-neutral-500">
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">What</th>
                <th className="px-3 py-2 font-medium">Before</th>
                <th className="px-3 py-2 font-medium">After</th>
              </tr>
            </thead>
            <tbody>
              {setup.history.map((change) => (
                <tr key={change.id} className="border-b border-neutral-100">
                  <td className="px-3 py-2 whitespace-nowrap text-neutral-600">
                    {when.format(new Date(change.at))}
                  </td>
                  <td className="px-3 py-2">{change.byEmail}</td>
                  <td className="px-3 py-2">{changeLabel(change)}</td>
                  <td className="px-3 py-2 text-neutral-600">
                    {shownValue(change.field, change.before)}
                  </td>
                  <td className="px-3 py-2">
                    {shownValue(change.field, change.after)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
