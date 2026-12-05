import { useState } from 'react'
import {
  accessLabels,
  changedDetails,
  changedDomain,
  changedNumber,
  domainRoles,
  jobsAccesses,
  reachByLabel,
  roleLabels,
  shownInManyPlaces,
} from '../domain/setup.ts'
import type {
  ClientDetails,
  ClientSetup,
  Domain,
  DomainFields,
  GlobalRecipient,
  JobsAccess,
  JobsSystem,
  NumberSetup,
  SetupChanges,
  TypedDetails,
} from '../domain/setup.ts'
import type { Changed } from '../server/functions/clients.ts'
import { useAction } from './action.ts'
import { useHydrated } from './hydrated.ts'
import {
  Field,
  HistoryTable,
  Outcome,
  RecipientsEditor,
  cell,
  headCell,
  headRow,
  input,
  kindsLabel,
  rowButton,
  saveButton,
  table,
  useSave,
} from './setup-parts.tsx'

type OnChange = (changes: SetupChanges) => Promise<Changed>

function DetailsForm({
  details,
  onChange,
}: {
  details: ClientDetails
  onChange: OnChange
}) {
  const hydrated = useHydrated()
  const [draft, setDraft] = useState<TypedDetails>({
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
        saving.start({ details: changedDetails(details, draft) })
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
              numbers: [changedNumber(number, { shownWhere, ringsTo })],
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

/** The agency's Global recipients as this client has them: each on, or switched off for this client alone. */
function GlobalRecipients({
  recipients,
  onChange,
}: {
  recipients: GlobalRecipient[]
  onChange: OnChange
}) {
  const hydrated = useHydrated()
  const save = useSave(onChange)
  if (recipients.length === 0)
    return (
      <p className="text-sm text-neutral-600">
        No Global recipients. Add them on the agency’s Global page.
      </p>
    )
  return (
    <>
      <table aria-label="From Global" className={table}>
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
            <tr key={recipient.id} className="border-b border-neutral-100">
              <th scope="row" className={`${cell} font-medium`}>
                {recipient.name}
                <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs font-normal text-neutral-600">
                  From Global
                </span>
              </th>
              <td className={cell}>{reachByLabel(recipient.reachBy)}</td>
              <td className={cell}>{recipient.address}</td>
              <td className={cell}>{kindsLabel(recipient.kinds)}</td>
              <td className={cell}>
                {!recipient.onForClient ? (
                  <span className="text-neutral-500">Off for this client</span>
                ) : recipient.enabled ? (
                  'On'
                ) : (
                  <span className="text-neutral-500">Off on Global</span>
                )}
              </td>
              <td className={`${cell} text-right`}>
                <button
                  type="button"
                  disabled={!hydrated || save.pending}
                  className={rowButton}
                  onClick={() => {
                    save.start({
                      globalRecipients: [
                        {
                          recipientId: recipient.id,
                          onForClient: !recipient.onForClient,
                        },
                      ],
                    })
                  }}
                >
                  {recipient.onForClient ? 'Switch off' : 'Switch on'}{' '}
                  <span className="sr-only">
                    {recipient.name} for this client
                  </span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Outcome refused={save.refused} failed={save.failed} />
    </>
  )
}

/** The controls for a domain's fields, for a row or for adding one. */
function DomainInputs({
  value,
  onEdit,
  label,
  disabled,
}: {
  value: DomainFields
  onEdit: (value: DomainFields) => void
  label: string
  disabled: boolean
}) {
  const text = (
    name: 'name' | 'owner' | 'dns' | 'mail',
    what: string,
    placeholder: string,
  ) => (
    <td className={cell}>
      <input
        aria-label={`${what} ${label}`}
        required={name === 'name'}
        maxLength={name === 'name' ? 253 : 200}
        disabled={disabled}
        placeholder={placeholder}
        value={value[name]}
        onChange={(event) => {
          onEdit({ ...value, [name]: event.target.value })
        }}
        className={input}
      />
    </td>
  )
  return (
    <>
      {text('name', 'Name of', 'example.com')}
      <td className={cell}>
        <select
          aria-label={`What ${label} is for`}
          disabled={disabled}
          value={value.role}
          onChange={(event) => {
            const role = domainRoles.find((each) => each === event.target.value)
            if (role) onEdit({ ...value, role })
          }}
          className={`${input} min-w-36`}
        >
          {domainRoles.map((role) => (
            <option key={role} value={role}>
              {roleLabels[role]}
            </option>
          ))}
        </select>
      </td>
      {text('owner', 'Who owns', 'Client')}
      {text('dns', 'Who controls the DNS of', 'Agency')}
      {text('mail', 'Where the mail of', 'Mail host')}
    </>
  )
}

function DomainRow({
  domain,
  onChange,
}: {
  domain: Domain
  onChange: OnChange
}) {
  const hydrated = useHydrated()
  const [draft, setDraft] = useState<DomainFields>(domain)
  const save = useSave(onChange)
  return (
    <tr className="border-b border-neutral-100 align-top">
      <DomainInputs
        value={draft}
        onEdit={setDraft}
        label={domain.name}
        disabled={!hydrated}
      />
      <td className={`${cell} text-right whitespace-nowrap`}>
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            aria-label={`Save ${domain.name}`}
            disabled={!hydrated || save.pending}
            className={rowButton}
            onClick={() => {
              save.start({
                domains: [
                  { id: domain.id, change: changedDomain(domain, draft) },
                ],
              })
            }}
          >
            Save
          </button>
          <button
            type="button"
            aria-label={`Remove ${domain.name}`}
            disabled={!hydrated || save.pending}
            className={rowButton}
            onClick={() => {
              save.start({ domains: [{ remove: domain.id }] })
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

const blankDomain: DomainFields = {
  name: '',
  role: 'website',
  owner: '',
  dns: '',
  mail: '',
}

/** The client's domains: what each is for, who owns it, who controls its DNS and where its mail is hosted. */
function Domains({
  domains,
  onChange,
}: {
  domains: Domain[]
  onChange: OnChange
}) {
  const hydrated = useHydrated()
  const [draft, setDraft] = useState<DomainFields>(blankDomain)
  const adding = useSave(onChange, () => {
    setDraft(blankDomain)
  })
  return (
    <form
      aria-label="Add domain"
      onSubmit={(event) => {
        event.preventDefault()
        adding.start({ domains: [{ add: draft }] })
      }}
    >
      <table className={table}>
        <thead>
          <tr className={headRow}>
            <th className={headCell}>Domain</th>
            <th className={headCell}>Role</th>
            <th className={headCell}>Owned by</th>
            <th className={headCell}>DNS controlled by</th>
            <th className={headCell}>Mail hosted at</th>
            <th className={headCell}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {domains.map((domain) => (
            <DomainRow
              key={JSON.stringify(domain)}
              domain={domain}
              onChange={onChange}
            />
          ))}
          <tr className="align-top">
            <DomainInputs
              value={draft}
              onEdit={setDraft}
              label="the new domain"
              disabled={!hydrated}
            />
            <td className={`${cell} text-right`}>
              <button
                type="submit"
                disabled={!hydrated || adding.pending}
                className={`${saveButton} whitespace-nowrap`}
              >
                Add domain
              </button>
              <Outcome refused={adding.refused} failed={adding.failed} />
            </td>
          </tr>
        </tbody>
      </table>
    </form>
  )
}

/** Which jobs system the client uses and how its jobs can be read. A key is set or replaced, never shown. */
function JobsForm({
  jobs,
  onChange,
}: {
  jobs: JobsSystem
  onChange: OnChange
}) {
  const hydrated = useHydrated()
  const [system, setSystem] = useState(jobs.system)
  const [access, setAccess] = useState<JobsAccess>(jobs.access)
  const [key, setKey] = useState('')
  // A saved key is never kept in the form: replacing one changes nothing else, so the form stays as it is.
  const save = useSave(onChange, () => {
    setKey('')
  })
  return (
    <form
      aria-label="Jobs system"
      className="flex max-w-2xl flex-col gap-3 rounded border border-neutral-200 bg-white p-4"
      onSubmit={(event) => {
        event.preventDefault()
        save.start({
          jobs: {
            ...(system.trim() === jobs.system ? {} : { system }),
            ...(access === jobs.access ? {} : { access }),
            ...(key.trim() === '' ? {} : { key }),
          },
        })
      }}
    >
      <Field label="System" id="jobs-system">
        <input
          id="jobs-system"
          maxLength={200}
          disabled={!hydrated}
          placeholder="Which jobs system the client uses"
          value={system}
          onChange={(event) => {
            setSystem(event.target.value)
          }}
          className={input}
        />
      </Field>
      <Field label="Jobs read by" id="jobs-access">
        <select
          id="jobs-access"
          disabled={!hydrated}
          value={access}
          onChange={(event) => {
            const chosen = jobsAccesses.find(
              (each) => each === event.target.value,
            )
            if (chosen !== undefined) setAccess(chosen)
          }}
          className={input}
        >
          {jobsAccesses.map((each) => (
            <option key={each} value={each}>
              {accessLabels[each]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={jobs.hasKey ? 'Replace key' : 'Key'} id="jobs-key">
        <div>
          <input
            id="jobs-key"
            type="password"
            autoComplete="off"
            maxLength={2000}
            disabled={!hydrated}
            placeholder={
              jobs.hasKey ? 'A key is set. Type a new one to replace it.' : ''
            }
            value={key}
            onChange={(event) => {
              setKey(event.target.value)
            }}
            className={input}
          />
          <p className="mt-1 text-xs text-neutral-500">
            {jobs.hasKey
              ? 'A key is set. It is never shown again.'
              : 'No key set. Once saved, it is never shown again.'}
          </p>
        </div>
      </Field>
      <div className="flex items-center gap-3 pl-[10.75rem]">
        <button
          type="submit"
          disabled={!hydrated || save.pending}
          className={saveButton}
        >
          Save jobs system
        </button>
        <Outcome refused={save.refused} failed={save.failed} />
      </div>
    </form>
  )
}

/** A client's setup: its business details, its numbers, its recipients, domains and jobs system, and the history of every change to them. */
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

      <section aria-labelledby="recipients-heading" className="mb-8">
        <h2 id="recipients-heading" className="mb-1 font-medium">
          Recipients
        </h2>
        <p className="mb-2 text-sm text-neutral-600">
          Who should get this client’s messages, and how. This is a record:
          Leads Dashboard sends nothing to anyone.
        </p>
        <RecipientsEditor
          recipients={setup.recipients}
          addLabel="Add recipient"
          onChange={(recipients) => onChange({ recipients })}
        />
        <h3 className="mt-4 mb-1 text-sm font-medium">From Global</h3>
        <GlobalRecipients
          recipients={setup.globalRecipients}
          onChange={onChange}
        />
      </section>

      <section aria-labelledby="domains-heading" className="mb-8">
        <h2 id="domains-heading" className="mb-2 font-medium">
          Domains
        </h2>
        <Domains domains={setup.domains} onChange={onChange} />
      </section>

      <section aria-labelledby="jobs-heading" className="mb-8">
        <h2 id="jobs-heading" className="mb-2 font-medium">
          Jobs system
        </h2>
        <JobsForm
          key={JSON.stringify(setup.jobs)}
          jobs={setup.jobs}
          onChange={onChange}
        />
      </section>

      <HistoryTable history={setup.history} />
    </>
  )
}
