import { schema } from '#/server/db/database'
import type { Database } from '#/server/db/database'

export type Delivery = typeof schema.deliveries.$inferSelect
export type NewDelivery = typeof schema.deliveries.$inferInsert

/** A delivery's body read as text, for parsing; the stored bytes stay as they came. */
export function bodyText(delivery: Delivery): string {
  return new TextDecoder().decode(delivery.body)
}

/** Stores a delivery exactly as received. Stored deliveries are never changed or deleted. */
export async function keep(
  db: Database,
  delivery: NewDelivery,
): Promise<Delivery> {
  const [kept] = await db.insert(schema.deliveries).values(delivery).returning()
  if (kept === undefined) throw new Error('the delivery was not stored')
  return kept
}
