// The agency's Dashboard on the database: each active client's Leads of the
// period, read by `leadsOf` as its own Leads page reads them, so the numbers
// are the same, and how many calls and texts wait in Unassigned.

import { asc, eq, max } from 'drizzle-orm'

import { byAttention, dashboardCounts } from '#/domain/dashboard'
import { periodStart } from '#/domain/client'
import { messagesOf } from '#/server/clients/clients'
import { schema } from '#/server/db/database'
import { leadsOf } from '#/server/leads/leads'
import type { DashboardRow } from '#/domain/dashboard'
import type { Database } from '#/server/db/database'

export interface Dashboard {
  /** Every active client, by who needs attention most. */
  clients: Array<DashboardRow>
  /** How many calls and texts are in Unassigned. */
  unassigned: number
}

/** When each client's latest call or text from someone came in. */
async function latestIn(db: Database): Promise<Map<number, Date>> {
  const rows = await db
    .select({
      clientId: schema.companyLinks.clientId,
      at: max(schema.messages.occurredAt),
    })
    .from(schema.messages)
    .innerJoin(
      schema.companyLinks,
      eq(schema.companyLinks.companyId, schema.messages.companyId),
    )
    .where(eq(schema.messages.direction, 'inbound'))
    .groupBy(schema.companyLinks.clientId)
  return new Map(
    rows.flatMap(({ clientId, at }) => (at === null ? [] : [[clientId, at]])),
  )
}

/** The Dashboard at `now`. */
export async function dashboardOf(db: Database, now: Date): Promise<Dashboard> {
  const since = periodStart(now)
  const clients = await db
    .select({ id: schema.clients.id, name: schema.clients.name })
    .from(schema.clients)
    .where(eq(schema.clients.active, true))
    .orderBy(asc(schema.clients.name))
  const links = await db
    .select({ clientId: schema.companyLinks.clientId })
    .from(schema.companyLinks)
  const latest = await latestIn(db)
  const rows: Array<DashboardRow> = []
  for (const client of clients) {
    const leads = await leadsOf(db, client.id, since)
    rows.push({
      id: client.id,
      name: client.name,
      companies: links.filter((link) => link.clientId === client.id).length,
      ...dashboardCounts(leads),
      latestInAt: latest.get(client.id)?.toISOString() ?? null,
    })
  }
  const { total } = await messagesOf(db, 'unassigned', { limit: 0 })
  return { clients: byAttention(rows), unassigned: total }
}
