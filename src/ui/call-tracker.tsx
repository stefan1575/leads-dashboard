import { useState } from 'react'
import type { ClientSummary } from '../domain/client.ts'
import type { Changed, CompanySummary } from '../server/functions/clients.ts'
import { useAction } from './action.ts'
import { useHydrated } from './hydrated.ts'

const none = ''

function companyName(company: CompanySummary): string {
  return company.name ?? `Company ${company.companyId}`
}

/** The call tracker's companies, each linked to a client or to none. */
export function CallTrackerPage({
  companies,
  clients,
  onLink,
}: {
  companies: CompanySummary[]
  clients: ClientSummary[]
  onLink: (company: CompanySummary, clientId: string | null) => Promise<Changed>
}) {
  const hydrated = useHydrated()
  const [refused, setRefused] = useState<string | null>(null)
  const linking = useAction(onLink, (result) => {
    setRefused(result.done ? null : result.refusedBecause)
  })
  const active = clients.filter((client) => client.active)

  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Call tracker</h1>
      <p className="mb-4 max-w-2xl text-sm text-neutral-600">
        Each company at the call tracker belongs to at most one client. Its
        calls and texts are that client’s; a company with no client has its
        calls and texts in Unassigned.
      </p>
      {refused && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {refused}
        </p>
      )}
      {linking.failed && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          Couldn’t reach Leads Dashboard to link that company. Try again.
        </p>
      )}
      {companies.length === 0 ? (
        <p className="text-neutral-600">
          The call tracker hasn’t listed any companies yet.
        </p>
      ) : (
        <table className="w-full max-w-4xl border-collapse bg-white text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-neutral-500">
              <th className="px-3 py-2 font-medium">Company</th>
              <th className="px-3 py-2 text-right font-medium">Calls</th>
              <th className="px-3 py-2 text-right font-medium">Texts</th>
              <th className="px-3 py-2 font-medium">Client</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((company) => {
              const linked = clients.find(
                (client) => client.id === company.clientId,
              )
              // A company linked to an inactive client still shows that client.
              const choices =
                linked && !linked.active ? [...active, linked] : active
              return (
                <tr
                  key={`${company.connectionId}/${company.companyId}`}
                  className="border-b border-neutral-100"
                >
                  <td className="px-3 py-2">
                    <span className="font-medium">{companyName(company)}</span>
                    <span className="ml-2 font-mono text-xs text-neutral-500">
                      {company.companyId}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {company.calls}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {company.texts}
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Client for ${companyName(company)}`}
                      disabled={!hydrated || linking.pending}
                      value={company.clientId ?? none}
                      onChange={(event) => {
                        const clientId = event.target.value
                        linking.start(
                          company,
                          clientId === none ? null : clientId,
                        )
                      }}
                      className="w-full max-w-xs rounded border border-neutral-300 bg-white px-2 py-1"
                    >
                      <option value={none}>No client (Unassigned)</option>
                      {choices.map((client) => (
                        <option key={client.id} value={client.id}>
                          {client.active
                            ? client.name
                            : `${client.name} (inactive)`}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </>
  )
}
