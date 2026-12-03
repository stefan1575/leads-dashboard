import { schema } from '#/server/db/database'
import type { Database } from '#/server/db/database'

export type Delivery = typeof schema.deliveries.$inferSelect
/** A delivery to store; a body given as text is stored as its UTF-8 bytes. */
export type NewDelivery = Omit<
  typeof schema.deliveries.$inferInsert,
  'body'
> & { body: Uint8Array | string }

/** A delivery's body read as text, for parsing; the stored bytes stay as they came. */
export function bodyText(delivery: Delivery): string {
  return new TextDecoder().decode(delivery.body)
}

/** Stores a delivery exactly as received. Stored deliveries are never changed or deleted. */
export async function keep(
  db: Database,
  delivery: NewDelivery,
): Promise<Delivery> {
  const body =
    typeof delivery.body === 'string'
      ? new TextEncoder().encode(delivery.body)
      : delivery.body
  const [kept] = await db
    .insert(schema.deliveries)
    .values({ ...delivery, body })
    .returning()
  if (kept === undefined) throw new Error('the delivery was not stored')
  return kept
}
