import { createServerFn } from '@tanstack/react-start'
import { healthRows } from '../../domain/health.ts'
import type { HealthChange, HealthRow } from '../../domain/health.ts'
import { systemClock } from '../../lib/clock.ts'
import { everyRow, secretDb } from '../db.ts'
import { staffOnly } from '../guard.ts'
import { checkAgency } from '../intake/health.ts'

/** How many of the newest changes Recent changes lists. */
export const shownChanges = 100

export interface HealthPage {
  /** Each connection's parts; one connection not yet checked when none has been. */
  connections: { connectionId: string | null; rows: HealthRow[] }[]
  changes: HealthChange[]
}

/** The signed-in staff member's agency's health: each part as last checked, and its recent changes. */
export const readHealth = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(async ({ context }): Promise<HealthPage> => {
    const rows = await everyRow((from, to) =>
      context.db
        .from('health')
        .select(
          'connection_id, part, status, message, checked_at, failing_since',
        )
        .order('connection_id')
        .order('part')
        .range(from, to),
    )
    const changes = await context.db
      .from('health_changes')
      .select('id, part, at, from_status, to_status, message')
      .order('at', { ascending: false })
      .order('id', { ascending: false })
      .limit(shownChanges)
    if (changes.error) throw new Error(changes.error.message)
    const byConnection = new Map<string, HealthRow[]>()
    for (const row of rows) {
      const checked: HealthRow = {
        part: row.part,
        status: row.status,
        message: row.message,
        checkedAt: new Date(row.checked_at).toISOString(),
        failingSince:
          row.failing_since === null
            ? null
            : new Date(row.failing_since).toISOString(),
      }
      const known = byConnection.get(row.connection_id)
      if (known) known.push(checked)
      else byConnection.set(row.connection_id, [checked])
    }
    const connections =
      byConnection.size === 0
        ? [{ connectionId: null, rows: healthRows([]) }]
        : [...byConnection].map(([connectionId, checked]) => ({
            connectionId,
            rows: healthRows(checked),
          }))
    return {
      connections,
      changes: changes.data.map((change) => ({
        id: change.id,
        part: change.part,
        at: new Date(change.at).toISOString(),
        from: change.from_status,
        to: change.to_status,
        message: change.message,
      })),
    }
  })

/** Whether any part of the agency's chain is failing, for the mark on Health in the menu. */
export const healthFailing = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(async ({ context }): Promise<boolean> => {
    const { data, error } = await context.db
      .from('health')
      .select('part')
      .eq('status', 'failing')
      .limit(1)
    if (error) throw new Error(error.message)
    return data.length > 0
  })

/**
 * Check now: reads the agency's call tracker on the spot and checks each part, as the scheduled read
 * does. It acts on the signed-in staff member's agency only.
 */
export const checkHealthNow = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .handler(async ({ context }): Promise<void> => {
    await checkAgency(secretDb(), context.agencyId, systemClock.now())
  })
