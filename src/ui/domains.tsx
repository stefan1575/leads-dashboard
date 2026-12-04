// A client's domains: each with its role, who owns it, who controls its DNS
// and where its mail is hosted.

import { useState } from 'react'

import {
  changedParts,
  domainFields,
  domainRoles,
  readDomain,
} from '#/domain/setup'
import {
  addClientDomain,
  removeClientDomain,
  saveClientDomain,
} from '#/server/functions/setup'
import {
  Problem,
  Section,
  Shown,
  input,
  saveButton,
  smallButton,
  useSave,
} from '#/ui/setup'
import type { Domain, DomainField } from '#/domain/setup'
import type { SavedDomain } from '#/server/functions/setup'

const blank: Domain = {
  name: '',
  role: 'Main site',
  owner: '',
  dns: '',
  mail: '',
}

const plain = (domain: SavedDomain): Domain => ({
  name: domain.name,
  role: domain.role,
  owner: domain.owner,
  dns: domain.dns,
  mail: domain.mail,
})

function DomainFields({
  typed,
  onChange,
}: {
  typed: Domain
  onChange: (typed: Domain) => void
}) {
  const text = (
    field: 'name' | 'owner' | 'dns' | 'mail',
    label: string,
    placeholder: string,
  ) => (
    <label className="space-y-1 text-sm">
      <span className="block font-medium">{label}</span>
      <input
        value={typed[field]}
        placeholder={placeholder}
        onChange={(event) => {
          onChange({ ...typed, [field]: event.target.value })
        }}
        className={input}
      />
    </label>
  )
  return (
    <div className="grid grid-cols-5 gap-3">
      {text('name', 'Domain', 'e.g. example-plumbing.test')}
      <label className="space-y-1 text-sm">
        <span className="block font-medium">Role</span>
        <select
          value={typed.role}
          onChange={(event) => {
            const role = domainRoles.find((r) => r === event.target.value)
            if (role !== undefined) onChange({ ...typed, role })
          }}
          className={input}
        >
          {domainRoles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </label>
      {text('owner', 'Who owns it', 'e.g. The client')}
      {text('dns', 'Who controls its DNS', 'e.g. The agency')}
      {text('mail', 'Where its mail is hosted', 'e.g. Its web host')}
    </div>
  )
}

export function Domains({
  clientId,
  domains,
}: {
  clientId: number
  domains: Array<SavedDomain>
}) {
  return (
    <Section
      title="Domains"
      intro="Each of this client's domains: what it is for, who owns it, who controls its DNS and where its mail is hosted."
    >
      {domains.length === 0 ? (
        <p className="text-sm text-neutral-600">No domains yet.</p>
      ) : (
        <table
          aria-label="Domains"
          className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm"
        >
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2 font-medium">Domain</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="px-3 py-2 font-medium">Who owns it</th>
              <th className="px-3 py-2 font-medium">Who controls its DNS</th>
              <th className="px-3 py-2 font-medium">
                Where its mail is hosted
              </th>
              <th className="w-44 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {domains.map((domain) => (
              <DomainLine key={domain.id} clientId={clientId} domain={domain} />
            ))}
          </tbody>
        </table>
      )}
      <AddDomain clientId={clientId} />
    </Section>
  )
}

function AddDomain({ clientId }: { clientId: number }) {
  const [typed, setTyped] = useState<Domain>(blank)
  const saving = useSave<never>()
  return (
    <form
      aria-label="New domain"
      className="space-y-3 rounded border border-neutral-200 bg-white p-4 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault()
        saving.run(() => addClientDomain({ data: { id: clientId, typed } }), {
          saved: () => {
            setTyped(blank)
          },
          stale: () => undefined,
        })
      }}
    >
      <p className="text-sm font-medium">New domain</p>
      <DomainFields typed={typed} onChange={setTyped} />
      <button
        type="submit"
        disabled={saving.busy}
        aria-label="Add new domain"
        className={saveButton}
      >
        Add
      </button>
      <Problem problem={saving.problem} />
    </form>
  )
}

/** One domain, with an editor that saves against what it started from, as a recipient's does. */
function DomainLine({
  clientId,
  domain,
}: {
  clientId: number
  domain: SavedDomain
}) {
  const stored = plain(domain)
  const [editing, setEditing] = useState<{
    from: Domain
    typed: Domain
  } | null>(null)
  const saving = useSave<Domain>()
  const removing = useSave<Domain>()
  const id = { id: clientId, domainId: domain.id }

  if (editing !== null)
    return (
      <tr className="border-b border-neutral-100 align-top last:border-0">
        <td colSpan={6} className="px-3 py-3">
          <form
            aria-label={`Edit ${domain.name}`}
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              const { from, typed } = editing
              saving.run(
                () => saveClientDomain({ data: { ...id, from, typed } }),
                {
                  saved: () => {
                    setEditing(null)
                  },
                  stale: (now) => {
                    const read = readDomain(typed)
                    const changed =
                      'problem' in read
                        ? null
                        : changedParts<Domain, DomainField>(
                            domainFields,
                            from,
                            read.domain,
                          )
                    const next: Domain = { ...now }
                    for (const field of domainFields)
                      if (changed === null || field in changed)
                        Object.assign(next, { [field]: typed[field] })
                    setEditing({ from: now, typed: next })
                  },
                },
              )
            }}
          >
            <DomainFields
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
    <tr className="border-b border-neutral-100 align-top last:border-0">
      <td className="px-3 py-2 font-medium">{domain.name}</td>
      <td className="px-3 py-2">{domain.role}</td>
      <td className="px-3 py-2">
        <Shown value={domain.owner} />
      </td>
      <td className="px-3 py-2">
        <Shown value={domain.dns} />
      </td>
      <td className="px-3 py-2">
        <Shown value={domain.mail} />
      </td>
      <td className="px-3 py-2">
        <div className="flex justify-end gap-2">
          <button
            type="button"
            aria-label={`Edit ${domain.name}`}
            className={smallButton}
            onClick={() => {
              saving.clear()
              removing.clear()
              setEditing({ from: stored, typed: stored })
            }}
          >
            Edit
          </button>
          <button
            type="button"
            disabled={removing.busy}
            aria-label={`Remove ${domain.name}`}
            className={smallButton}
            onClick={() => {
              removing.run(
                () => removeClientDomain({ data: { ...id, from: stored } }),
                { saved: () => undefined, stale: () => undefined },
              )
            }}
          >
            Remove
          </button>
        </div>
        <Problem problem={removing.problem} />
      </td>
    </tr>
  )
}
