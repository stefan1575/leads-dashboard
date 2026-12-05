// Every delivery is stored first, exactly as received; then what it holds is turned into Messages.
import type { DeliveryKind } from '../../domain/delivery.ts'
import {
  callMessage,
  replacesHeldVersion,
  textMessage,
} from '../../domain/message.ts'
import type { Channel, Message } from '../../domain/message.ts'
import type { Db } from '../../lib/db.ts'
import * as wire from '../call-tracker/wire.ts'
import { fromBytea, toBytea } from '../db.ts'

export interface Connection {
  id: string
  agencyId: string
  apiUrl: string
  apiKey: string
  webhookSecret: string
}

export async function findConnection(
  db: Db,
  id: string,
): Promise<Connection | null> {
  const { data, error } = await db
    .from('call_tracker_connections')
    .select()
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (
    data && {
      id: data.id,
      agencyId: data.agency_id,
      apiUrl: data.api_url,
      apiKey: data.api_key,
      webhookSecret: data.webhook_secret,
    }
  )
}

/** What a delivery holds that the app derives anything from. */
export type Derived =
  | { kind: 'messages'; messages: Message[] }
  | { kind: 'companies'; companies: wire.TrackedCompany[] }
  | { kind: 'numbers'; numbers: wire.TrackedNumber[] }
  | { kind: 'recording'; callId: string }

export type Reading =
  { ok: true; derived: Derived } | { ok: false; reason: string }

/** Reads a delivery's body for what it holds, or why it's refused. The same body always reads the same. */
export function read(
  kind: DeliveryKind,
  body: Uint8Array,
  contentType: string | null,
  about: string | null,
): Reading {
  const messages = <T>(
    parsed: wire.Parsed<T[]>,
    toMessage: (item: T) => Message,
  ): Reading =>
    parsed.ok
      ? {
          ok: true,
          derived: { kind: 'messages', messages: parsed.value.map(toMessage) },
        }
      : parsed
  switch (kind) {
    case 'call.completed': {
      const parsed = wire.webhookCall(body)
      return parsed.ok
        ? {
            ok: true,
            derived: {
              kind: 'messages',
              messages: [callMessage(parsed.value)],
            },
          }
        : parsed
    }
    case 'calls':
      return messages(wire.calls(body), callMessage)
    case 'texts':
      return messages(wire.texts(body), textMessage)
    case 'companies': {
      const parsed = wire.companies(body)
      return parsed.ok
        ? { ok: true, derived: { kind: 'companies', companies: parsed.value } }
        : parsed
    }
    case 'numbers': {
      const parsed = wire.numbers(body)
      return parsed.ok
        ? { ok: true, derived: { kind: 'numbers', numbers: parsed.value } }
        : parsed
    }
    case 'recording':
      if (!contentType?.startsWith('audio/'))
        return { ok: false, reason: 'not audio' }
      if (body.length === 0) return { ok: false, reason: 'empty' }
      if (about === null) return { ok: false, reason: 'of no call' }
      return { ok: true, derived: { kind: 'recording', callId: about } }
  }
}

export interface Received {
  connection: Connection
  receivedAt: Date
  channel: Channel
  kind: DeliveryKind
  about: string | null
  request: string
  status: number | null
  contentType: string | null
  signature: string | null
  body: Uint8Array
  /** Set when the delivery is refused before its body is read: a wrong signature, an error status. */
  refusedBecause: string | null
}

export interface Stored {
  id: number
  accepted: boolean
  refusedBecause: string | null
}

/** Stores a delivery as received, accepted or refused, then derives Messages from it if it was accepted. */
export async function take(db: Db, received: Received): Promise<Stored> {
  const reading: Reading =
    received.refusedBecause === null
      ? read(received.kind, received.body, received.contentType, received.about)
      : { ok: false, reason: received.refusedBecause }
  const { data, error } = await db
    .from('deliveries')
    .insert({
      agency_id: received.connection.agencyId,
      connection_id: received.connection.id,
      received_at: received.receivedAt.toISOString(),
      channel: received.channel,
      kind: received.kind,
      about: received.about,
      request: received.request,
      status: received.status,
      content_type: received.contentType,
      signature: received.signature,
      body: toBytea(received.body),
      accepted: reading.ok,
      refused_because: reading.ok ? null : reading.reason,
      item_count: itemCount(reading),
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  if (reading.ok)
    await apply(
      db,
      received.connection,
      data.id,
      received.channel,
      reading.derived,
    )
  return {
    id: data.id,
    accepted: reading.ok,
    refusedBecause: reading.ok ? null : reading.reason,
  }
}

function itemCount(reading: Reading): number | null {
  if (!reading.ok) return null
  if (reading.derived.kind === 'messages')
    return reading.derived.messages.length
  if (reading.derived.kind === 'companies')
    return reading.derived.companies.length
  if (reading.derived.kind === 'numbers') return reading.derived.numbers.length
  return null
}

async function apply(
  db: Db,
  connection: Pick<Connection, 'id' | 'agencyId'>,
  deliveryId: number,
  channel: Channel,
  derived: Derived,
): Promise<void> {
  if (derived.kind === 'companies') {
    await applyCompanies(db, connection, deliveryId, derived.companies)
    return
  }
  if (derived.kind === 'numbers') {
    await applyNumbers(db, connection, deliveryId, derived.numbers)
    return
  }
  // A recording is found by the delivery that holds it.
  if (derived.kind !== 'messages') return
  if (derived.messages.length === 0) return
  const rows = derived.messages.map((message) => ({
    agency_id: connection.agencyId,
    connection_id: connection.id,
    kind: message.kind,
    tracker_id: message.trackerId,
    company_id: message.companyId,
    tracking_number: message.trackingNumber,
    customer_number: message.customerNumber,
    customer_name: message.customerName,
    direction: message.direction,
    at: message.at,
    status: message.kind === 'call' ? message.status : null,
    duration_seconds: message.kind === 'call' ? message.durationSeconds : null,
    body: message.kind === 'text' ? message.body : null,
    recording_url: message.kind === 'call' ? message.recordingUrl : null,
    delivery_id: deliveryId,
    from_channel: channel,
  }))
  const { error } = await db.from('messages').upsert(rows, {
    onConflict: 'connection_id,kind,tracker_id',
    ignoreDuplicates: !replacesHeldVersion(channel),
  })
  if (error) throw new Error(error.message)
}

/** Names each listed company as the listing does; a company the listing leaves out keeps its last name. */
async function applyCompanies(
  db: Db,
  connection: Pick<Connection, 'id' | 'agencyId'>,
  deliveryId: number,
  companies: wire.TrackedCompany[],
): Promise<void> {
  if (companies.length === 0) return
  const { error } = await db.from('companies').upsert(
    companies.map((company) => ({
      agency_id: connection.agencyId,
      connection_id: connection.id,
      tracker_id: company.id,
      name: company.name,
      delivery_id: deliveryId,
    })),
    { onConflict: 'connection_id,tracker_id' },
  )
  if (error) throw new Error(error.message)
}

/** Gives each listed number the Source the listing does; a number the listing leaves out keeps its last. */
async function applyNumbers(
  db: Db,
  connection: Pick<Connection, 'id' | 'agencyId'>,
  deliveryId: number,
  numbers: wire.TrackedNumber[],
): Promise<void> {
  // A listing that names one number twice is taken at its last mention, as one upsert can't hold both.
  const latest = new Map(numbers.map((number) => [number.number, number]))
  if (latest.size === 0) return
  const { error } = await db.from('tracking_numbers').upsert(
    [...latest.values()].map((number) => ({
      agency_id: connection.agencyId,
      connection_id: connection.id,
      number: number.number,
      tracker_id: number.id,
      company_id: number.companyId,
      source: number.source,
      active: number.active,
      delivery_id: deliveryId,
    })),
    { onConflict: 'connection_id,number' },
  )
  if (error) throw new Error(error.message)
}

/** Throws away an agency's Messages, companies and numbers and derives them again from its accepted deliveries, in the order they came. */
export async function rebuildMessages(db: Db, agencyId: string): Promise<void> {
  for (const table of ['messages', 'companies', 'tracking_numbers'] as const) {
    const removed = await db.from(table).delete().eq('agency_id', agencyId)
    if (removed.error) throw new Error(removed.error.message)
  }
  const pageSize = 100
  for (let after = 0; ;) {
    const { data, error } = await db
      .from('deliveries')
      .select(
        'id, connection_id, agency_id, channel, kind, about, content_type, body',
      )
      .eq('agency_id', agencyId)
      .eq('accepted', true)
      // Recordings derive nothing: a call's recording is found by the delivery that holds it.
      .neq('kind', 'recording')
      .gt('id', after)
      .order('id')
      .limit(pageSize)
    if (error) throw new Error(error.message)
    for (const row of data) {
      const reading = read(
        row.kind,
        fromBytea(row.body),
        row.content_type,
        row.about,
      )
      if (!reading.ok)
        throw new Error(
          `delivery ${String(row.id)} was accepted but now reads as ${reading.reason}`,
        )
      await apply(
        db,
        { id: row.connection_id, agencyId: row.agency_id },
        row.id,
        row.channel,
        reading.derived,
      )
    }
    const last = data.at(-1)
    if (!last || data.length < pageSize) return
    after = last.id
  }
}
