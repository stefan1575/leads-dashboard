// The agency's Dashboard: one row per active client, and which needs attention
// most. Its counts come from `tabCounts`, the Leads tabs' own function, so a
// row says what that client's Leads page says.

import { tabCounts } from '#/domain/lead'
import type { LeadState } from '#/domain/lead'

/** One client on the Dashboard, for the period every client page shows. */
export interface DashboardRow {
  id: number
  name: string
  /** How many call tracker companies are linked to it. */
  companies: number
  /** People who called or texted it in the period: its Leads page's All. */
  reachedOut: number
  neverReached: number
  needsFollowUp: number
  /** When its latest call or text from someone came in, of any date, ISO 8601; null when none has. */
  latestInAt: string | null
}

/** A client's counts on the Dashboard, from its Leads of the period. */
export function dashboardCounts(
  leads: ReadonlyArray<{ state: LeadState }>,
): Pick<DashboardRow, 'reachedOut' | 'neverReached' | 'needsFollowUp'> {
  const counts = tabCounts(leads)
  return {
    reachedOut: counts.all,
    neverReached: counts['never-reached'],
    needsFollowUp: counts['needs-follow-up'],
  }
}

/** People a client has yet to answer: never reached, or waiting since they were. */
export const waiting = (row: DashboardRow): number =>
  row.neverReached + row.needsFollowUp

/**
 * The rows by who needs attention most: the most people waiting first, then
 * the most never reached, then the latest to hear from someone, then by name.
 */
export function byAttention(
  rows: ReadonlyArray<DashboardRow>,
): Array<DashboardRow> {
  return [...rows].sort(
    (a, b) =>
      waiting(b) - waiting(a) ||
      b.neverReached - a.neverReached ||
      (b.latestInAt ?? '').localeCompare(a.latestInAt ?? '') ||
      a.name.localeCompare(b.name),
  )
}
