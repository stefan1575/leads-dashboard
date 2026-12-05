// The agency's Dashboard: every active client at a glance, the one that needs attention most first.
import type { LeadCounts } from './lead.ts'

/** One client's row: the same counts as its own Leads page, and when it last heard from a person. */
export interface DashboardRow {
  clientId: string
  name: string
  counts: LeadCounts
  /** When the client's latest call or text from a person came in, at any time; null when none ever did. */
  latestAt: string | null
}

/**
 * The rows, the one that needs attention most first: the most people never reached, then the most who
 * need follow-up, then the one heard from most recently, then by name.
 */
export function byAttention(rows: readonly DashboardRow[]): DashboardRow[] {
  const latest = (row: DashboardRow): number =>
    row.latestAt === null ? -Infinity : Date.parse(row.latestAt)
  return [...rows].sort(
    (a, b) =>
      b.counts['never-reached'] - a.counts['never-reached'] ||
      b.counts['needs-follow-up'] - a.counts['needs-follow-up'] ||
      latest(b) - latest(a) ||
      a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
  )
}
