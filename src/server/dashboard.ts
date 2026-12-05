// The agency's Dashboard. Every function here acts as the signed-in staff member, so row level security
// keeps it to their agency.
import { systemClock } from '../lib/clock.ts'
import { periodStart } from '../domain/activity.ts'
import { byAttention } from '../domain/dashboard.ts'
import type { DashboardRow } from '../domain/dashboard.ts'
import type { Db } from '../lib/db.ts'
import { sources } from './activity.ts'
import { everyRow } from './db.ts'
import { periodOf } from './leads.ts'

export interface Dashboard {
  /** The period counted: the last 30 days, from `since` up to `until`, the time the page was read. */
  since: string
  until: string
  /** One row per active client, the one that needs attention most first. */
  rows: DashboardRow[]
  /** How many calls and texts belong to no client yet. */
  unassigned: number
}

/**
 * Every active client with its Leads page's counts of the 30 days up to `now` and its latest call or text,
 * and how many wait in Unassigned. `now` is the time the page is read, as for Leads.
 */
export async function agencyDashboard(
  db: Db,
  now: Date = systemClock.now(),
): Promise<Dashboard> {
  const since = periodStart(now)
  const [clients, numbers, unassigned] = await Promise.all([
    everyRow((from, to) =>
      db
        .from('clients')
        .select('id, name')
        .eq('active', true)
        .order('id')
        .range(from, to),
    ),
    sources(db),
    unassignedCount(db),
  ])
  const rows = await Promise.all(
    clients.map(async (client): Promise<DashboardRow> => {
      const { period, latestFromPeople } = await periodOf(
        db,
        client.id,
        since,
        now,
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
    since: since.toISOString(),
    until: now.toISOString(),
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
