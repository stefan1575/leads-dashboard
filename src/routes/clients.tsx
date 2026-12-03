import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import {
  addNewClient,
  listAllClients,
  renameAClient,
  setAClientActive,
} from '#/server/functions/clients'
import type { ClientSummary } from '#/server/functions/clients'

export const Route = createFileRoute('/clients')({
  loader: () => listAllClients(),
  component: Clients,
})

const button = 'rounded px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-100'

function Clients() {
  const clients = Route.useLoaderData()
  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Clients</h1>
        <p className="text-sm text-neutral-600">
          The businesses the agency works for. A client&apos;s calls and texts
          are those of the call tracker companies linked to it.
        </p>
      </div>
      <AddClient />
      {clients.length === 0 ? (
        <p className="text-sm text-neutral-600">No clients yet.</p>
      ) : (
        <table className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm">
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Call tracker companies</th>
              <th className="w-20 px-3 py-2 text-right font-medium">Calls</th>
              <th className="w-20 px-3 py-2 text-right font-medium">Texts</th>
              <th className="w-24 px-3 py-2 font-medium">Status</th>
              <th className="w-56 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {clients.map((client) => (
              <ClientLine key={client.id} client={client} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function AddClient() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <form
      className="flex items-end gap-3 rounded border border-neutral-200 bg-white p-4 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault()
        setBusy(true)
        void addNewClient({ data: { name } })
          .then(async (added) => {
            setProblem(added.done ? null : added.problem)
            if (added.done) setName('')
            await router.invalidate()
          })
          .finally(() => {
            setBusy(false)
          })
      }}
    >
      <label className="flex-1 space-y-1 text-sm">
        <span className="block font-medium">Add a client</span>
        <input
          required
          placeholder="Business name"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
          }}
          className="w-full rounded border border-neutral-300 px-3 py-2"
        />
        {problem === null ? null : (
          <span role="alert" className="block text-red-800">
            {problem}
          </span>
        )}
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
      >
        Add
      </button>
    </form>
  )
}

function ClientLine({ client }: { client: ClientSummary }) {
  const router = useRouter()
  const [renaming, setRenaming] = useState(false)
  return (
    <tr
      className={`border-b border-neutral-100 last:border-0 ${client.active ? '' : 'text-neutral-500'}`}
    >
      <td className="px-3 py-2">
        {renaming ? (
          <Rename
            client={client}
            onDone={() => {
              setRenaming(false)
            }}
          />
        ) : (
          <Link
            to="/client/$clientId"
            params={{ clientId: String(client.id) }}
            className="font-medium hover:underline"
          >
            {client.name}
          </Link>
        )}
      </td>
      <td className="px-3 py-2">
        {client.companyNames.length === 0 ? (
          <Link to="/call-tracker" className="text-neutral-500 underline">
            None linked
          </Link>
        ) : (
          client.companyNames.join(', ')
        )}
      </td>
      <td className="px-3 py-2 text-right tabular-nums">
        {String(client.calls)}
      </td>
      <td className="px-3 py-2 text-right tabular-nums">
        {String(client.texts)}
      </td>
      <td className="px-3 py-2">{client.active ? 'Active' : 'Inactive'}</td>
      <td className="space-x-1 px-3 py-2 text-right">
        {renaming ? null : (
          <button
            type="button"
            className={button}
            aria-label={`Rename ${client.name}`}
            onClick={() => {
              setRenaming(true)
            }}
          >
            Rename
          </button>
        )}
        <button
          type="button"
          className={button}
          aria-label={`${client.active ? 'Deactivate' : 'Reactivate'} ${client.name}`}
          onClick={() => {
            void setAClientActive({
              data: { id: client.id, active: !client.active },
            }).then(() => router.invalidate())
          }}
        >
          {client.active ? 'Deactivate' : 'Reactivate'}
        </button>
      </td>
    </tr>
  )
}

function Rename({
  client,
  onDone,
}: {
  client: ClientSummary
  onDone: () => void
}) {
  const router = useRouter()
  const [name, setName] = useState(client.name)
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <form
      className="space-y-1"
      onSubmit={(event) => {
        event.preventDefault()
        void renameAClient({ data: { id: client.id, name } }).then(
          async (renamed) => {
            if (!renamed.done) {
              setProblem(renamed.problem)
              return
            }
            await router.invalidate()
            onDone()
          },
        )
      }}
    >
      <div className="flex gap-2">
        <input
          autoFocus
          required
          aria-label={`New name for ${client.name}`}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
          }}
          className="flex-1 rounded border border-neutral-300 px-2 py-1"
        />
        <button
          type="submit"
          className="rounded bg-neutral-900 px-3 py-1 text-white"
        >
          Save
        </button>
        <button type="button" className={button} onClick={onDone}>
          Cancel
        </button>
      </div>
      {problem === null ? null : (
        <p role="alert" className="text-red-800">
          {problem}
        </p>
      )}
    </form>
  )
}
