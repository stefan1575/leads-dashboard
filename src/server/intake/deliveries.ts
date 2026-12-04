import { and, desc, eq, lt } from 'drizzle-orm'

import { schema } from '#/server/db/database'
import type { Database } from '#/server/db/database'
import type { z } from 'zod'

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

/**
 * What the newest accepted answer to a request held, read as `shape`, e.g. the
 * call tracker's newest list of companies; null when none has come in.
 */
export async function newestAnswer<T extends z.ZodType>(
  db: Database,
  request: string,
  shape: T,
): Promise<z.infer<T> | null> {
  const [newest] = await db
    .select()
    .from(schema.deliveries)
    .where(
      and(
        eq(schema.deliveries.request, request),
        eq(schema.deliveries.accepted, true),
      ),
    )
    .orderBy(desc(schema.deliveries.id))
    .limit(1)
  if (newest === undefined) return null
  let json: unknown
  try {
    json = JSON.parse(bodyText(newest))
  } catch {
    return null
  }
  const parsed = shape.safeParse(json)
  return parsed.success ? parsed.data : null
}

/** How many deliveries one page of the Deliveries page shows. */
export const deliveriesPerPage = 200

/** One page of stored deliveries, newest first. */
export interface DeliveriesPage {
  deliveries: Array<Delivery>
  /** Where the next older page starts, given as its `before`; null when there are no older ones. */
  older: number | null
}

/** The newest deliveries stored before the one with id `before`, or the newest of all when it is not given. */
export async function deliveriesPage(
  db: Database,
  before?: number,
  size: number = deliveriesPerPage,
): Promise<DeliveriesPage> {
  const rows = await db
    .select()
    .from(schema.deliveries)
    .where(before === undefined ? undefined : lt(schema.deliveries.id, before))
    .orderBy(desc(schema.deliveries.id))
    .limit(size + 1)
  const deliveries = rows.slice(0, size)
  const last = deliveries.at(-1)
  return {
    deliveries,
    older: rows.length > size && last !== undefined ? last.id : null,
  }
}
