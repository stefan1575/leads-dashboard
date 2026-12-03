import { createServerFn } from '@tanstack/react-start'
import { desc } from 'drizzle-orm'

import { getApp } from '#/server/app'
import { schema } from '#/server/db/database'
import { describeDelivery } from '#/server/intake/describe'
import type { DeliveryItem } from '#/server/intake/describe'

export interface DeliveryRow {
  id: number
  receivedAt: string
  channel: 'webhook' | 'api'
  request: string
  accepted: boolean
  refusal: string | null
  items: Array<DeliveryItem>
}

/** What has come in from the call tracker, newest first. */
export const listDeliveries = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Array<DeliveryRow>> => {
    const { db } = await getApp()
    const rows = await db
      .select()
      .from(schema.deliveries)
      .orderBy(desc(schema.deliveries.id))
      .limit(200)
    return rows.map((row) => ({
      id: row.id,
      receivedAt: row.receivedAt.toISOString(),
      channel: row.channel,
      request: row.request,
      accepted: row.accepted,
      refusal: row.refusal,
      items: describeDelivery(row),
    }))
  },
)
