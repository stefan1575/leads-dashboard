// The agency's Dashboard. Every function here acts as the signed-in staff member, so row level security
// keeps it to their agency.
import { periodStart } from '../domain/activity.ts'
import { byAttention } from '../domain/dashboard.ts'
import type { DashboardRow } from '../domain/dashboard.ts'
import { leadCounts } from '../domain/lead.ts'
import type { Db } from '../lib/db.ts'
import { lastHeard, sources } from './activity.ts'
import { everyRow } from './db.ts'
import { periodOf } from './leads.ts'

export interface Dashboard {
  /** The period counted, from `since` up to `until`; both null when the agency has heard nothing yet. */
  since: string | null
  until: string | null
  /** One row per active client, the one that needs attention most first. */
  rows: DashboardRow[]
  /** How many calls and texts belong to no client yet. */
  unassigned: number
}

/** Every active client with its Leads page's counts and its latest call or text, and how many wait in Unassigned. */
export async function agencyDashboard(db: Db): Promise<Dashboard> {
  const [clients, until, numbers, unassigned] = await Promise.all([
    everyRow((from, to) =>
      db
        .from('clients')
        .select('id, name')
        .eq('active', true)
        .order('id')
        .range(from, to),
    ),
    lastHeard(db),
    sources(db),
    unassignedCount(db),
  ])
  const since = until ? periodStart(until) : null
  const rows = await Promise.all(
    clients.map(async (client): Promise<DashboardRow> => {
      if (!until || !since)
        return {
          clientId: client.id,
          name: client.name,
          counts: leadCounts([]),
          latestAt: null,
        }
      const { period, latestFromPeople } = await periodOf(
        db,
        client.id,
        since,
        until,
        numbers,
      )
      return {
        clientId: client.id,
        name: client.name,
        counts: period.counts,
        latestAt: latestFromPeople,
      }
    }),
  )
  return {
    since: since?.toISOString() ?? null,
    until: until?.toISOString() ?? null,
    rows: byAttention(rows),
    unassigned,
  }
}

async function unassignedCount(db: Db): Promise<number> {
  const { count, error } = await db
    .rpc('unassigned_messages', {}, { count: 'exact' })
    .select('id')
    .range(0, 0)
  if (error) throw new Error(error.message)
  return count ?? 0
}
