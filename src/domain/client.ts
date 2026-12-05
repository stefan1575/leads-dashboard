// What a client is, and what the switcher offers.

/** A client of the agency, with the names of the call tracker companies linked to it. */
export interface ClientSummary {
  id: string
  name: string
  active: boolean
  companies: string[]
}

/** What the switcher lists for what was typed, in its order: Agency, clients with a company, inactive clients. */
export interface SwitcherChoices {
  agency: boolean
  linked: ClientSummary[]
  inactive: ClientSummary[]
}

/** The name the agency's own side goes by in the switcher. */
export const agencyChoice = 'Agency'

/** The one form a client's name is kept in. Null when nothing is left. */
export function clientName(typed: string): string | null {
  const name = typed.trim().replace(/\s+/g, ' ')
  return name === '' ? null : name
}

function matches(name: string, query: string): boolean {
  return name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
}

const byName = (a: ClientSummary, b: ClientSummary): number =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })

/**
 * The switcher's choices that match `query`: Agency first, then active clients with a company linked,
 * then inactive clients, each group by name. An active client with no company linked has nothing to show yet.
 */
export function switcherChoices(
  clients: readonly ClientSummary[],
  query: string,
): SwitcherChoices {
  const found = clients.filter((client) => matches(client.name, query))
  return {
    agency: matches(agencyChoice, query),
    linked: found
      .filter((client) => client.active && client.companies.length > 0)
      .sort(byName),
    inactive: found.filter((client) => !client.active).sort(byName),
  }
}
