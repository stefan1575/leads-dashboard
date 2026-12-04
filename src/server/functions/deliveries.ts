import { createServerFn } from '@tanstack/react-start'
import type { DeliverySummary } from '../../domain/delivery.ts'
import { staffOnly } from '../guard.ts'

/** How many of the newest deliveries the page lists. */
export const shownDeliveries = 200

/** The signed-in staff member's agency's deliveries, newest first. */
export const listDeliveries = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(async ({ context }): Promise<DeliverySummary[]> => {
    const { data, error } = await context.db
      .from('deliveries')
      .select(
        'id, received_at, channel, kind, about, request, status, accepted, refused_because, item_count',
      )
      .order('received_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(shownDeliveries)
    if (error) throw new Error(error.message)
    return data.map((row) => ({
      id: row.id,
      receivedAt: new Date(row.received_at).toISOString(),
      channel: row.channel,
      kind: row.kind,
      about: row.about,
      request: row.request,
      status: row.status,
      accepted: row.accepted,
      refusedBecause: row.refused_because,
      itemCount: row.item_count,
    }))
  })
