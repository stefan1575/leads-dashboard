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

/** How many days back every client page shows. */
export const periodDays = 30

/** When the period every client page shows begins, for a page shown at `now`. */
export const periodStart = (now: Date): Date =>
  new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000)

/** How many calls and texts one page of a list shows. */
export const pageSize = 200

/** Which page of a list was asked for: a whole number from 1, else the first. */
export const pageNumber = (asked: unknown): number =>
  typeof asked === 'number' && Number.isInteger(asked) && asked >= 1 ? asked : 1

/**
 * The pages a list links to from page `page` of `total` messages: the newer
 * one, and the next. A page past the end, which a list that shrank since its
 * link was made can ask for, links back to the last page that has any.
 */
export function pagerLinks(
  total: number,
  page: number,
  size: number = pageSize,
): { newer: number | null; next: number | null } {
  const lastPage = Math.max(1, Math.ceil(total / size))
  return {
    newer: page > 1 ? Math.min(page - 1, lastPage) : null,
    next: page < lastPage ? page + 1 : null,
  }
}
