import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import type { ClientSummary } from '../domain/client.ts'
import type { Changed } from '../server/functions/clients.ts'
import { useAction } from './action.ts'
import { useHydrated } from './hydrated.ts'

const button =
  'rounded border border-neutral-300 px-3 py-1 hover:bg-neutral-100 disabled:opacity-50'

/** The agency's clients: adding one, renaming one, and marking one inactive or active again. */
export function ClientsPage({
  clients,
  onAdd,
  onRename,
  onSetActive,
}: {
  clients: ClientSummary[]
  onAdd: (name: string) => Promise<Changed>
  onRename: (clientId: string, name: string) => Promise<Changed>
  onSetActive: (clientId: string, active: boolean) => Promise<Changed>
}) {
  const hydrated = useHydrated()
  const [name, setName] = useState('')
  const [refused, setRefused] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<{
    id: string
    name: string
  } | null>(null)
  const told = (result: Changed): boolean => {
    setRefused(result.done ? null : result.refusedBecause)
    return result.done
  }
  const adding = useAction(onAdd, (result) => {
    if (told(result)) setName('')
  })
  const renamed = useAction(onRename, (result) => {
    if (told(result)) setRenaming(null)
  })
  const activating = useAction(onSetActive, (result) => {
    told(result)
  })
  const failed = adding.failed || renamed.failed || activating.failed

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Clients</h1>

      <form
        className="mb-6 flex max-w-2xl gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          adding.start(name)
        }}
      >
        <label className="sr-only" htmlFor="new-client-name">
          New client’s name
        </label>
        <input
          id="new-client-name"
          required
          disabled={!hydrated}
          maxLength={200}
          placeholder="Business name"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
          }}
          className="min-w-0 flex-1 rounded border border-neutral-300 px-3 py-1.5 text-sm"
        />
        <button
          type="submit"
          disabled={!hydrated || adding.pending}
          className="rounded bg-neutral-900 px-4 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          Add client
        </button>
      </form>

      {refused && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {refused}
        </p>
      )}
      {failed && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          Couldn’t reach Leads Dashboard to save that. Try again.
        </p>
      )}

      {clients.length === 0 ? (
        <p className="text-neutral-600">
          No clients yet. Add one, then link its call tracker company on the
          Call tracker page.
        </p>
      ) : (
        <table className="w-full max-w-4xl border-collapse bg-white text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-neutral-500">
              <th className="px-3 py-2 font-medium">Client</th>
              <th className="px-3 py-2 font-medium">Call tracker companies</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {clients.map((client) => (
              <tr key={client.id} className="border-b border-neutral-100">
                <td className="px-3 py-2">
                  {renaming?.id === client.id ? (
                    <form
                      className="flex gap-2"
                      onSubmit={(event) => {
                        event.preventDefault()
                        renamed.start(client.id, renaming.name)
                      }}
                    >
                      <input
                        aria-label={`New name for ${client.name}`}
                        required
                        maxLength={200}
                        autoFocus
                        value={renaming.name}
                        onChange={(event) => {
                          setRenaming({
                            id: client.id,
                            name: event.target.value,
                          })
                        }}
                        className="min-w-0 flex-1 rounded border border-neutral-300 px-2 py-1"
                      />
                      <button
                        type="submit"
                        disabled={renamed.pending}
                        className={button}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className={button}
                        onClick={() => {
                          setRenaming(null)
                        }}
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <Link
                      to="/clients/$clientId"
                      params={{ clientId: client.id }}
                      className="font-medium hover:underline"
                    >
                      {client.name}
                    </Link>
                  )}
                </td>
                <td className="px-3 py-2 text-neutral-700">
                  {client.companies.length > 0 ? (
                    client.companies.join(', ')
                  ) : (
                    <span className="text-neutral-500">None linked</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {client.active ? (
                    'Active'
                  ) : (
                    <span className="text-neutral-500">Inactive</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {renaming?.id !== client.id && (
                    <span className="inline-flex gap-2">
                      <button
                        type="button"
                        disabled={!hydrated}
                        className={button}
                        onClick={() => {
                          setRefused(null)
                          setRenaming({ id: client.id, name: client.name })
                        }}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        disabled={!hydrated || activating.pending}
                        className={button}
                        onClick={() => {
                          activating.start(client.id, !client.active)
                        }}
                      >
                        {client.active ? 'Mark inactive' : 'Mark active'}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
