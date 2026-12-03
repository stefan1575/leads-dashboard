// Turns deliveries into Messages. Messages are only ever derived from stored
// deliveries, so they can always be rebuilt from them.

import { and, asc, eq } from 'drizzle-orm'

import { replaces } from '#/domain/message'
import {
  callSchema,
  callsPageSchema,
  textsPageSchema,
  webhookSchema,
} from '#/server/call-tracker'
import { schema } from '#/server/db/database'
import { bodyText } from './deliveries'
import type { Call, Text } from '#/server/call-tracker'
import type { Database } from '#/server/db/database'

type Delivery = typeof schema.deliveries.$inferSelect
type NewMessage = typeof schema.messages.$inferInsert

function fromCall(call: Call, delivery: Delivery): NewMessage {
  return {
    id: call.id,
    kind: 'call',
    companyId: call.companyId,
    trackingNumber: call.trackingNumber,
    source: call.source,
    contactNumber: call.contactNumber,
    contactName: call.contactName,
    direction: call.direction,
    status: call.status,
    occurredAt: new Date(call.startedAt),
    finishedAt: new Date(call.finishedAt),
    durationSeconds: call.durationSeconds,
    hasRecording: call.hasRecording,
    body: null,
    deliveryId: delivery.id,
    channel: delivery.channel,
  }
}

function fromText(text: Text, delivery: Delivery): NewMessage {
  return {
    id: text.id,
    kind: 'text',
    companyId: text.companyId,
    trackingNumber: text.trackingNumber,
    source: text.source,
    contactNumber: text.contactNumber,
    contactName: null,
    direction: text.direction,
    status: null,
    occurredAt: new Date(text.sentAt),
    finishedAt: null,
    durationSeconds: null,
    hasRecording: false,
    body: text.body,
    deliveryId: delivery.id,
    channel: delivery.channel,
  }
}

function parse(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

/** The calls and texts a delivery holds; none for a refused one or one that holds neither. */
export function messagesIn(delivery: Delivery): Array<NewMessage> {
  if (!delivery.accepted) return []
  const body = parse(bodyText(delivery))
  if (delivery.channel === 'webhook') {
    const webhook = webhookSchema.safeParse(body)
    return webhook.success ? [fromCall(webhook.data.call, delivery)] : []
  }
  if (delivery.request.startsWith('GET /v1/calls/')) {
    const call = callSchema.safeParse(body)
    return call.success ? [fromCall(call.data, delivery)] : []
  }
  if (
    delivery.request.startsWith('GET /v1/calls?') ||
    delivery.request === 'GET /v1/calls'
  ) {
    const page = callsPageSchema.safeParse(body)
    return page.success ? page.data.data.map((c) => fromCall(c, delivery)) : []
  }
  if (
    delivery.request.startsWith('GET /v1/texts?') ||
    delivery.request === 'GET /v1/texts'
  ) {
    const page = textsPageSchema.safeParse(body)
    return page.success ? page.data.data.map((t) => fromText(t, delivery)) : []
  }
  return []
}

/**
 * Takes one Message into the database, unless the version there should be shown instead.
 * The webhook and the API can take in the same Message at once, so each write
 * only lands if what it read is still there; otherwise it reads again.
 */
async function takeMessage(db: Database, message: NewMessage): Promise<void> {
  for (;;) {
    const inserted = await db
      .insert(schema.messages)
      .values(message)
      .onConflictDoNothing({ target: schema.messages.id })
      .returning({ id: schema.messages.id })
    if (inserted.length > 0) return
    const [current] = await db
      .select({
        channel: schema.messages.channel,
        deliveryId: schema.messages.deliveryId,
      })
      .from(schema.messages)
      .where(eq(schema.messages.id, message.id))
    if (current === undefined) continue
    if (!replaces(message, current)) return
    const updated = await db
      .update(schema.messages)
      .set(message)
      .where(
        and(
          eq(schema.messages.id, message.id),
          eq(schema.messages.deliveryId, current.deliveryId),
        ),
      )
      .returning({ id: schema.messages.id })
    if (updated.length > 0) return
  }
}

/** Takes the Messages in a delivery into the database, keeping whichever version of each should be shown. */
export async function deriveMessages(
  db: Database,
  delivery: Delivery,
): Promise<void> {
  for (const message of messagesIn(delivery)) await takeMessage(db, message)
}

/**
 * Derives the Message of every accepted webhook delivery again. A webhook is
 * stored before its Message is made, so one stored just before the app stopped
 * may have none yet; this runs as the app starts. A Message already there is
 * kept unless this version should replace it, so running it again changes nothing.
 */
export async function projectWebhooks(db: Database): Promise<void> {
  const webhooks = await db
    .select()
    .from(schema.deliveries)
    .where(
      and(
        eq(schema.deliveries.channel, 'webhook'),
        eq(schema.deliveries.accepted, true),
      ),
    )
    .orderBy(asc(schema.deliveries.id))
  for (const delivery of webhooks) await deriveMessages(db, delivery)
}

/** Throws away every Message and derives them again from the stored deliveries. */
export async function rebuildMessages(db: Database): Promise<void> {
  await db.delete(schema.messages)
  const all = await db
    .select()
    .from(schema.deliveries)
    .orderBy(asc(schema.deliveries.id))
  for (const delivery of all) await deriveMessages(db, delivery)
}
