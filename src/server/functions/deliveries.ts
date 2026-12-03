import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import { deliveriesPage } from '#/server/intake/deliveries'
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

/** One page of what has come in from the call tracker, newest first, and where the next older page starts. */
export const listDeliveries = createServerFn({ method: 'GET' })
  .validator(z.object({ before: z.number().int().optional() }))
  .handler(
    async ({
      data,
    }): Promise<{ deliveries: Array<DeliveryRow>; older: number | null }> => {
      const { db } = await getApp()
      const { deliveries, older } = await deliveriesPage(db, data.before)
      return {
        deliveries: deliveries.map((row) => ({
          id: row.id,
          receivedAt: row.receivedAt.toISOString(),
          channel: row.channel,
          request: row.request,
          accepted: row.accepted,
          refusal: row.refusal,
          items: describeDelivery(row),
        })),
        older,
      }
    },
  )
