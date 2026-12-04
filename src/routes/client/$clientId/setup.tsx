import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import {
  getSetup,
  saveClientDetails,
  saveClientNumber,
} from '#/server/functions/setup'
import { fieldLabel, valueText } from '#/domain/setup'
import type { Change, SetupNumber, SetupPage } from '#/server/functions/setup'
import type { ReactNode } from 'react'

export const Route = createFileRoute('/client/$clientId/setup')({
  loader: ({ params }) => getSetup({ data: { id: Number(params.clientId) } }),
  component: Setup,
})

/**
 * The server renders this first and the browser then takes it over, so both
 * must write the same text: one locale and one time zone, named on screen.
 */
const when = (iso: string): string =>
  `${new Date(iso).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })} UTC`

const input = 'w-full rounded border border-neutral-300 px-3 py-2 text-sm'
const saveButton =
  'rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50'

function Setup() {
  const setup = Route.useLoaderData()
  return (
    <div className="max-w-6xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Setup</h1>
        <p className="text-sm text-neutral-600">
          {setup.details.name}&apos;s business details and numbers. Every change
          is kept in its History, with who made it and when.
        </p>
      </div>
      <Details setup={setup} />
      <Numbers setup={setup} />
      <History setup={setup} />
    </div>
  )
}

function Section({
  title,
  intro,
  children,
}: {
  title: string
  intro?: ReactNode
  children: ReactNode
}) {
  const id = `section-${title.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div>
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {intro === undefined ? null : (
          <p className="text-sm text-neutral-600">{intro}</p>
        )}
      </div>
      {children}
    </section>
  )
}

/** Runs a save, then shows its problem or reloads the page's data. */
function useSave(): {
  busy: boolean
  problem: string | null
  saved: boolean
  run: (save: () => Promise<Change>, onSaved?: () => void) => void
} {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  return {
    busy,
    problem,
    saved,
    run: (save, onSaved) => {
      setBusy(true)
      setSaved(false)
      void save()
        .then(async (change) => {
          setProblem(change.done ? null : change.problem)
          setSaved(change.done)
          if (change.done) {
            await router.invalidate()
            onSaved?.()
          }
        })
        .finally(() => {
          setBusy(false)
        })
    },
  }
}

/** The business details as the form shows them. */
interface DetailsForm {
  name: string
  active: boolean
  trade: string
  serviceArea: string
  sites: string
  ownerName: string
}

function Details({ setup }: { setup: SetupPage }) {
  const { details } = setup
  const stored: DetailsForm = {
    name: details.name,
    active: details.active,
    trade: details.trade,
    serviceArea: details.serviceArea,
    sites: details.sites.join('\n'),
    ownerName: details.ownerName,
  }
  // Only what this editor typed. A field not typed in shows what is saved now,
  // so a reload after anyone's save updates it without losing what is typed.
  const [drafts, setDrafts] = useState<Partial<DetailsForm>>({})
  const shown: DetailsForm = { ...stored, ...drafts }
  const { name, active, trade, serviceArea, sites, ownerName } = shown
  const draft =
    <TKey extends keyof DetailsForm>(key: TKey) =>
    (value: DetailsForm[TKey]) => {
      setDrafts((current) => ({ ...current, [key]: value }))
    }
  const [setName, setActive, setTrade, setServiceArea, setSites, setOwnerName] =
    [
      draft('name'),
      draft('active'),
      draft('trade'),
      draft('serviceArea'),
      draft('sites'),
      draft('ownerName'),
    ] as const
  const save = useSave()
  // Only what this editor changed, so a save doesn't undo another one made since the page loaded.
  const edited = {
    ...(name === stored.name ? {} : { name }),
    ...(active === stored.active ? {} : { active }),
    ...(trade === stored.trade ? {} : { trade }),
    ...(serviceArea === stored.serviceArea ? {} : { serviceArea }),
    ...(sites === stored.sites ? {} : { sites }),
    ...(ownerName === stored.ownerName ? {} : { ownerName }),
  }
  const field = (
    label: string,
    value: string,
    set: (value: string) => void,
    placeholder: string,
  ) => (
    <label className="space-y-1 text-sm">
      <span className="block font-medium">{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          set(event.target.value)
        }}
        className={input}
      />
    </label>
  )
  return (
    <Section title="Business details">
      <form
        className="grid grid-cols-2 gap-4 rounded border border-neutral-200 bg-white p-4 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault()
          const submitted: Partial<DetailsForm> = edited
          save.run(
            () =>
              saveClientDetails({
                data: {
                  id: setup.id,
                  details: edited,
                },
              }),
            () => {
              // What was saved is now the stored value; anything typed since stays a draft.
              setDrafts((current) =>
                Object.fromEntries(
                  Object.entries(current).filter(
                    ([key, value]) =>
                      submitted[key as keyof DetailsForm] !== value,
                  ),
                ),
              )
            },
          )
        }}
      >
        {field('Name', name, setName, 'Business name')}
        {field("Owner's name", ownerName, setOwnerName, 'e.g. Dana Fairbrook')}
        {field('Trade', trade, setTrade, 'e.g. Plumbing')}
        {field(
          'Service area',
          serviceArea,
          setServiceArea,
          'e.g. North Austin',
        )}
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Sites</span>
          <textarea
            rows={3}
            value={sites}
            placeholder="One per line, e.g. example-plumbing.test"
            onChange={(event) => {
              setSites(event.target.value)
            }}
            className={input}
          />
        </label>
        <label className="flex items-center gap-2 self-start pt-6 text-sm">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => {
              setActive(event.target.checked)
            }}
          />
          <span className="font-medium">Active</span>
          <span className="text-neutral-500">
            (the agency works for this client now)
          </span>
        </label>
        <div className="col-span-2 flex items-center gap-3">
          <button type="submit" disabled={save.busy} className={saveButton}>
            Save details
          </button>
          {save.problem === null ? null : (
            <span role="alert" className="text-sm text-red-800">
              {save.problem}
            </span>
          )}
          {save.saved ? (
            <span role="status" className="text-sm text-neutral-600">
              Saved
            </span>
          ) : null}
        </div>
      </form>
    </Section>
  )
}

function Numbers({ setup }: { setup: SetupPage }) {
  const flagged = setup.numbers.filter((n) => n.flagged).length
  return (
    <Section
      title="Numbers"
      intro="The tracking numbers of this client's call tracker companies, as the call tracker lists them: they can't be added or removed here. For each, say where it is shown, one place per line, and which number it rings."
    >
      {!setup.numbersListed ? (
        <p className="text-sm text-neutral-600">
          The call tracker hasn&apos;t listed its numbers yet.
        </p>
      ) : setup.numbers.length === 0 ? (
        <p className="text-sm text-neutral-600">
          No numbers: no call tracker company with numbers is linked to this
          client.
        </p>
      ) : (
        <>
          {flagged === 0 ? null : (
            <p
              role="alert"
              className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              {flagged === 1
                ? '1 number is shown in more than one place, so its calls can’t say where the person saw it.'
                : `${String(flagged)} numbers are shown in more than one place, so their calls can’t say where the person saw them.`}
            </p>
          )}
          <table
            aria-label="Numbers"
            className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm"
          >
            <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2 font-medium">Number</th>
                <th className="px-3 py-2 font-medium">Source</th>
                <th className="w-24 px-3 py-2 text-right font-medium">Calls</th>
                <th className="w-64 px-3 py-2 font-medium">Where shown</th>
                <th className="w-48 px-3 py-2 font-medium">Rings to</th>
                <th className="w-24 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {setup.numbers.map((number) => (
                <NumberLine
                  // A new key after each save, so the typed text starts from what was saved.
                  key={`${number.id}:${number.shownWhere.join('\n')}:${number.ringsTo}`}
                  clientId={setup.id}
                  number={number}
                />
              ))}
            </tbody>
          </table>
        </>
      )}
    </Section>
  )
}

function NumberLine({
  clientId,
  number,
}: {
  clientId: number
  number: SetupNumber
}) {
  const [shownWhere, setShownWhere] = useState(number.shownWhere.join('\n'))
  const [ringsTo, setRingsTo] = useState(number.ringsTo)
  const save = useSave()
  const formId = `number-${number.id}`
  return (
    <tr
      className={`border-b border-neutral-100 align-top last:border-0 ${number.active ? '' : 'text-neutral-500'}`}
    >
      <td className="px-3 py-2">
        <div className="font-medium tabular-nums">{number.number}</div>
        <div className="text-xs text-neutral-500">{number.companyName}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {number.active ? null : (
            <span className="rounded bg-neutral-200 px-2 py-0.5 text-xs font-medium uppercase text-neutral-700">
              Inactive
            </span>
          )}
          {number.flagged ? (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
              Shown in {String(number.shownWhere.length)} places
            </span>
          ) : null}
        </div>
      </td>
      <td className="px-3 py-2">{number.source}</td>
      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
        {number.calls === 0 ? (
          <span className="text-neutral-500">None yet</span>
        ) : (
          String(number.calls)
        )}
      </td>
      <td className="px-3 py-2">
        <textarea
          form={formId}
          rows={2}
          aria-label={`Where ${number.number} is shown`}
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
          form={formId}
          aria-label={`What ${number.number} rings`}
          placeholder="e.g. (512) 555-0100"
          value={ringsTo}
          onChange={(event) => {
            setRingsTo(event.target.value)
          }}
          className={input}
        />
        {save.problem === null ? null : (
          <p role="alert" className="pt-1 text-red-800">
            {save.problem}
          </p>
        )}
      </td>
      <td className="px-3 py-2 text-right">
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault()
            save.run(() =>
              saveClientNumber({
                data: {
                  id: clientId,
                  numberId: number.id,
                  shownWhere,
                  ringsTo,
                },
              }),
            )
          }}
        >
          <button
            type="submit"
            disabled={save.busy}
            aria-label={`Save ${number.number}`}
            className="rounded bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            Save
          </button>
        </form>
      </td>
    </tr>
  )
}

function History({ setup }: { setup: SetupPage }) {
  return (
    <Section
      title="History"
      intro="Every change to this client's setup, newest first."
    >
      {setup.history.length === 0 ? (
        <p className="text-sm text-neutral-600">No changes yet.</p>
      ) : (
        <table
          aria-label="History"
          className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm"
        >
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="w-52 px-3 py-2 font-medium">When</th>
              <th className="w-56 px-3 py-2 font-medium">Who</th>
              <th className="px-3 py-2 font-medium">What</th>
              <th className="px-3 py-2 font-medium">Before</th>
              <th className="px-3 py-2 font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {setup.history.map((entry) => (
              <tr
                key={entry.id}
                className="border-b border-neutral-100 align-top last:border-0"
              >
                <td className="px-3 py-2 tabular-nums">{when(entry.at)}</td>
                <td className="px-3 py-2">
                  {entry.by ?? (
                    <span className="text-neutral-500">Outside the app</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {fieldLabel[entry.field]}
                  {entry.number === null ? null : (
                    <span className="text-neutral-500"> of {entry.number}</span>
                  )}
                </td>
                <td className="px-3 py-2 text-neutral-600">
                  {valueText(entry.before) || (
                    <span className="text-neutral-400">(empty)</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {valueText(entry.after) || (
                    <span className="text-neutral-400">(empty)</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
