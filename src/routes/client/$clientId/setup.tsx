import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import {
  getSetup,
  saveClientDetail,
  saveClientNumber,
} from '#/server/functions/setup'
import {
  changedNumberParts,
  fieldLabel,
  sameValue,
  valueText,
} from '#/domain/setup'
import type { NumberSettings, SetupValue } from '#/domain/setup'
import type {
  SetupNumber,
  SetupPage,
  SetupSave,
} from '#/server/functions/setup'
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

/** What a save says back to the editor: why it failed, and, when someone else changed the part first, what it is now. */
type Saved<TNow> = SetupSave<TNow>

/**
 * Runs a save, then reloads the page's data either way, so every part not
 * being edited shows what is saved now. What is being edited stays as typed.
 */
function useSave<TNow>(): {
  busy: boolean
  problem: string | null
  run: (
    save: () => Promise<Saved<TNow>>,
    handle: { saved: () => void; stale: (now: TNow) => void },
  ) => void
  clear: () => void
} {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  return {
    busy,
    problem,
    clear: () => {
      setProblem(null)
    },
    run: (save, handle) => {
      setBusy(true)
      void save()
        .then(async (result) => {
          await router.invalidate()
          if (result.done) {
            setProblem(null)
            handle.saved()
            return
          }
          setProblem(result.problem)
          if ('now' in result) handle.stale(result.now)
        })
        .finally(() => {
          setBusy(false)
        })
    },
  }
}

const smallButton =
  'rounded border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50'

function Problem({ problem }: { problem: string | null }) {
  return problem === null ? null : (
    <p role="alert" className="pt-1 text-sm text-red-800">
      {problem}
    </p>
  )
}

/** A value as the page shows it, or that it is empty. */
function Shown({ value }: { value: SetupValue }) {
  const text = valueText(value)
  return text === '' ? (
    <span className="text-neutral-400">Not given</span>
  ) : (
    <span className="whitespace-pre-line">
      {Array.isArray(value) ? value.join('\n') : text}
    </span>
  )
}

/**
 * One business detail, shown as saved, with its own editor. The editor
 * keeps the value it started from, and saves against it: if someone else
 * changed it meanwhile, the save is refused and says so, and the editor
 * starts from that value instead, with what was typed kept.
 */
function Detail<TStored extends SetupValue>({
  label,
  stored,
  toText,
  read,
  multiline = false,
  placeholder,
  save,
}: {
  label: string
  stored: TStored
  toText: (value: TStored) => string
  /** A value the server sends back as this detail's, if it is one. */
  read: (value: SetupValue) => TStored | undefined
  multiline?: boolean
  placeholder: string
  save: (from: TStored, typed: string) => Promise<Saved<SetupValue>>
}) {
  const [editing, setEditing] = useState<{
    from: TStored
    typed: string
  } | null>(null)
  const saving = useSave<SetupValue>()
  const changedMeanwhile =
    editing !== null && toText(editing.from) !== toText(stored)
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-3 border-b border-neutral-100 px-4 py-3 last:border-0">
      <dt className="pt-1.5 text-sm font-medium">{label}</dt>
      <dd className="text-sm">
        {editing === null ? (
          <div className="flex items-start justify-between gap-3">
            <div className="pt-1.5">
              <Shown value={stored} />
            </div>
            <button
              type="button"
              aria-label={`Edit ${label}`}
              className={smallButton}
              onClick={() => {
                saving.clear()
                setEditing({ from: stored, typed: toText(stored) })
              }}
            >
              Edit
            </button>
          </div>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault()
              const { from, typed } = editing
              saving.run(() => save(from, typed), {
                saved: () => {
                  setEditing(null)
                },
                stale: (now) => {
                  const value = read(now)
                  if (value !== undefined) setEditing({ from: value, typed })
                },
              })
            }}
          >
            {multiline ? (
              <textarea
                rows={3}
                aria-label={label}
                placeholder={placeholder}
                value={editing.typed}
                onChange={(event) => {
                  setEditing({ ...editing, typed: event.target.value })
                }}
                className={input}
              />
            ) : (
              <input
                aria-label={label}
                placeholder={placeholder}
                value={editing.typed}
                onChange={(event) => {
                  setEditing({ ...editing, typed: event.target.value })
                }}
                className={input}
              />
            )}
            {changedMeanwhile ? (
              <p className="text-sm text-amber-900">
                Someone else has saved it as{' '}
                {toText(stored) === '' ? 'empty' : `“${valueText(stored)}”`}{' '}
                since you started editing.
              </p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving.busy}
                aria-label={`Save ${label}`}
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
        )}
      </dd>
    </div>
  )
}

/** Whether the agency works for the client now: one click changes it. */
function Active({ clientId, active }: { clientId: number; active: boolean }) {
  const saving = useSave<SetupValue>()
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-3 border-b border-neutral-100 px-4 py-3 last:border-0">
      <dt className="pt-1.5 text-sm font-medium">Active</dt>
      <dd className="text-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="pt-1.5">
            {active
              ? 'Yes: the agency works for this client now'
              : 'No: the agency doesn’t work for this client now'}
          </div>
          <button
            type="button"
            disabled={saving.busy}
            className={smallButton}
            onClick={() => {
              saving.run(
                () =>
                  saveClientDetail({
                    data: {
                      id: clientId,
                      edit: { field: 'active', from: active, to: !active },
                    },
                  }),
                { saved: () => undefined, stale: () => undefined },
              )
            }}
          >
            {active ? 'Mark inactive' : 'Mark active'}
          </button>
        </div>
        <Problem problem={saving.problem} />
      </dd>
    </div>
  )
}

const textDetails: ReadonlyArray<{
  field: 'name' | 'ownerName' | 'trade' | 'serviceArea'
  label: string
  placeholder: string
}> = [
  { field: 'name', label: 'Name', placeholder: 'Business name' },
  {
    field: 'ownerName',
    label: "Owner's name",
    placeholder: 'e.g. Dana Fairbrook',
  },
  { field: 'trade', label: 'Trade', placeholder: 'e.g. Plumbing' },
  {
    field: 'serviceArea',
    label: 'Service area',
    placeholder: 'e.g. North Austin',
  },
]

function Details({ setup }: { setup: SetupPage }) {
  const { details } = setup
  return (
    <Section title="Business details">
      <dl className="rounded border border-neutral-200 bg-white shadow-sm">
        {textDetails.map(({ field, label, placeholder }) => (
          <Detail
            key={field}
            label={label}
            stored={details[field]}
            toText={(value) => value}
            read={(value) => (typeof value === 'string' ? value : undefined)}
            placeholder={placeholder}
            save={(from, to) =>
              saveClientDetail({
                data: { id: setup.id, edit: { field, from, to } },
              })
            }
          />
        ))}
        <Detail
          label="Sites"
          stored={details.sites}
          toText={(value) => value.join('\n')}
          read={(value) => (Array.isArray(value) ? value : undefined)}
          multiline
          placeholder="One per line, e.g. example-plumbing.test"
          save={(from, to) =>
            saveClientDetail({
              data: { id: setup.id, edit: { field: 'sites', from, to } },
            })
          }
        />
        <Active clientId={setup.id} active={details.active} />
      </dl>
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
                <th className="w-40 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {setup.numbers.map((number) => (
                <NumberLine
                  key={number.id}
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

const sameSettings = (a: NumberSettings, b: NumberSettings): boolean =>
  sameValue(a.shownWhere, b.shownWhere) && sameValue(a.ringsTo, b.ringsTo)

/**
 * One tracking number: what the call tracker says of it, and where it is
 * shown and what it rings, with an editor that saves against what it
 * started from, as a business detail's does.
 */
function NumberLine({
  clientId,
  number,
}: {
  clientId: number
  number: SetupNumber
}) {
  const stored: NumberSettings = {
    shownWhere: number.shownWhere,
    ringsTo: number.ringsTo,
  }
  const [editing, setEditing] = useState<{
    from: NumberSettings
    shownWhere: string
    ringsTo: string
  } | null>(null)
  const saving = useSave<NumberSettings>()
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
      {editing === null ? (
        <>
          <td className="px-3 py-2">
            <Shown value={number.shownWhere} />
          </td>
          <td className="px-3 py-2 tabular-nums">
            <Shown value={number.ringsTo} />
          </td>
          <td className="px-3 py-2 text-right">
            <button
              type="button"
              aria-label={`Edit ${number.number}`}
              className={smallButton}
              onClick={() => {
                saving.clear()
                setEditing({
                  from: stored,
                  shownWhere: stored.shownWhere.join('\n'),
                  ringsTo: stored.ringsTo,
                })
              }}
            >
              Edit
            </button>
          </td>
        </>
      ) : (
        <>
          <td className="px-3 py-2">
            <textarea
              form={formId}
              rows={2}
              aria-label={`Where ${number.number} is shown`}
              placeholder="One place per line"
              value={editing.shownWhere}
              onChange={(event) => {
                setEditing({ ...editing, shownWhere: event.target.value })
              }}
              className={input}
            />
          </td>
          <td className="px-3 py-2">
            <input
              form={formId}
              aria-label={`What ${number.number} rings`}
              placeholder="e.g. (512) 555-0100"
              value={editing.ringsTo}
              onChange={(event) => {
                setEditing({ ...editing, ringsTo: event.target.value })
              }}
              className={input}
            />
            {sameSettings(editing.from, stored) ? null : (
              <p className="pt-1 text-amber-900">
                Someone else has saved this number since you started editing:
                shown at {valueText(stored.shownWhere) || 'nowhere'}, ringing{' '}
                {stored.ringsTo || 'nothing'}.
              </p>
            )}
            <Problem problem={saving.problem} />
          </td>
          <td className="px-3 py-2 text-right">
            <form
              id={formId}
              className="flex justify-end gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                const { from, shownWhere, ringsTo } = editing
                saving.run(
                  () =>
                    saveClientNumber({
                      data: {
                        id: clientId,
                        numberId: number.id,
                        from,
                        shownWhere,
                        ringsTo,
                      },
                    }),
                  {
                    saved: () => {
                      setEditing(null)
                    },
                    stale: (now) => {
                      // Keep what was edited; a part left as it was, read
                      // the way the save reads it, follows what is saved
                      // now, so the retry doesn't put back what someone
                      // else changed.
                      const changed = changedNumberParts(from, {
                        shownWhere,
                        ringsTo,
                      })
                      setEditing({
                        from: now,
                        shownWhere:
                          changed !== null && !('shownWhere' in changed)
                            ? now.shownWhere.join('\n')
                            : shownWhere,
                        ringsTo:
                          changed !== null && !('ringsTo' in changed)
                            ? now.ringsTo
                            : ringsTo,
                      })
                    },
                  },
                )
              }}
            >
              <button
                type="submit"
                disabled={saving.busy}
                aria-label={`Save ${number.number}`}
                className="rounded bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
              >
                Save
              </button>
              <button
                type="button"
                aria-label={`Cancel editing ${number.number}`}
                className={smallButton}
                onClick={() => {
                  saving.clear()
                  setEditing(null)
                }}
              >
                Cancel
              </button>
            </form>
          </td>
        </>
      )}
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
