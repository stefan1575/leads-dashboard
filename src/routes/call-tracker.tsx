import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import {
  listAllClients,
  listCallTrackerCompanies,
  setCompanyClient,
} from '#/server/functions/clients'
import type { ClientSummary, CompanyRow } from '#/server/functions/clients'

export const Route = createFileRoute('/call-tracker')({
  loader: async () => ({
    companies: await listCallTrackerCompanies(),
    clients: await listAllClients(),
  }),
  component: CallTracker,
})

function CallTracker() {
  const { companies, clients } = Route.useLoaderData()
  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Call tracker</h1>
        <p className="text-sm text-neutral-600">
          The call tracker&apos;s companies. Link each to the client it belongs
          to: its calls and texts are then that client&apos;s. Those of a
          company with no client wait in{' '}
          <Link to="/unassigned" className="underline">
            Unassigned
          </Link>
          .
        </p>
      </div>
      {companies.length === 0 ? (
        <p className="text-sm text-neutral-600">
          The call tracker hasn&apos;t listed any companies yet.
        </p>
      ) : (
        <table className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm">
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2 font-medium">Company</th>
              <th className="w-28 px-3 py-2 font-medium">Its id</th>
              <th className="w-20 px-3 py-2 text-right font-medium">Calls</th>
              <th className="w-20 px-3 py-2 text-right font-medium">Texts</th>
              <th className="w-96 px-3 py-2 font-medium">Client</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((company) => (
              <CompanyLine
                key={company.id}
                company={company}
                clients={clients}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function CompanyLine({
  company,
  clients,
}: {
  company: CompanyRow
  clients: Array<ClientSummary>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const change = (clientId: number | null) => {
    setBusy(true)
    void setCompanyClient({ data: { companyId: company.id, clientId } })
      .then(() => router.invalidate())
      .finally(() => {
        setBusy(false)
      })
  }
  const active = clients.filter((client) => client.active)
  const inactive = clients.filter((client) => !client.active)
  return (
    <tr className="border-b border-neutral-100 last:border-0">
      <td className="px-3 py-2 font-medium">{company.name}</td>
      <td className="px-3 py-2 font-mono text-xs text-neutral-600">
        {company.id}
      </td>
      <td className="px-3 py-2 text-right tabular-nums">
        {String(company.calls)}
      </td>
      <td className="px-3 py-2 text-right tabular-nums">
        {String(company.texts)}
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <select
            aria-label={`Client for ${company.name}`}
            disabled={busy}
            value={company.client === null ? '' : String(company.client.id)}
            onChange={(event) => {
              change(
                event.target.value === '' ? null : Number(event.target.value),
              )
            }}
            className={`flex-1 rounded border px-2 py-1 ${company.client === null ? 'border-amber-300 bg-amber-50' : 'border-neutral-300 bg-white'}`}
          >
            <option value="">No client: in Unassigned</option>
            <optgroup label="Clients">
              {active.map((client) => (
                <option key={client.id} value={String(client.id)}>
                  {client.name}
                </option>
              ))}
            </optgroup>
            {inactive.length === 0 ? null : (
              <optgroup label="Inactive clients">
                {inactive.map((client) => (
                  <option key={client.id} value={String(client.id)}>
                    {client.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {company.client === null ? null : (
            <button
              type="button"
              disabled={busy}
              aria-label={`Unlink ${company.name}`}
              onClick={() => {
                change(null)
              }}
              className="rounded px-2 py-1 text-neutral-700 hover:bg-neutral-100"
            >
              Unlink
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}
