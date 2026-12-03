// What a client is to the switcher: who is listed, in which order, and who a
// typed search finds.

export interface SwitcherClient {
  id: number
  name: string
  active: boolean
  /** How many call tracker companies are linked to it. */
  companies: number
}

export type SwitcherGroup =
  'Clients' | 'No company linked yet' | 'Inactive clients'

/** The group a client is listed in: those with a company first, then those without, then inactive ones. */
export function switcherGroup(client: SwitcherClient): SwitcherGroup {
  if (!client.active) return 'Inactive clients'
  return client.companies > 0 ? 'Clients' : 'No company linked yet'
}

const groupOrder: ReadonlyArray<SwitcherGroup> = [
  'Clients',
  'No company linked yet',
  'Inactive clients',
]

/** Lower case, without accents and with single spaces, so "Café" is found by "cafe". */
const folded = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Whether a name is found by what was typed: every word typed appears in it, whatever the case or accents. */
export function nameMatches(name: string, typed: string): boolean {
  const words = folded(typed).split(' ').filter(Boolean)
  const target = folded(name)
  return words.every((word) => target.includes(word))
}

/**
 * The switcher's list after Agency: each group in order, its clients by name,
 * only those the typed text finds, and no empty group.
 */
export function switcherGroups(
  clients: ReadonlyArray<SwitcherClient>,
  typed = '',
): Array<{ group: SwitcherGroup; clients: Array<SwitcherClient> }> {
  const found = clients
    .filter((client) => nameMatches(client.name, typed))
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
  return groupOrder
    .map((group) => ({
      group,
      clients: found.filter((client) => switcherGroup(client) === group),
    }))
    .filter(({ clients: listed }) => listed.length > 0)
}

/** A client's name in one form: trimmed, with single spaces. Null when nothing is left. */
export function clientName(typed: string): string | null {
  const name = typed.replace(/\s+/g, ' ').trim()
  return name === '' ? null : name
}

/** Whether Agency is found by what was typed. */
export const agencyMatches = (typed: string): boolean =>
  nameMatches('Agency', typed)
