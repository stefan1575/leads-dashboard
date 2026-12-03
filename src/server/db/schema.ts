// The database's tables. `deliveries` keeps everything the call tracker sends,
// exactly as received; the database refuses to change or delete a row there
// (see the migration that adds `deliveries_are_kept`). Messages are derived
// from deliveries and can always be rebuilt from them.

import {
  boolean,
  customType,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
})

export const deliveries = pgTable(
  'deliveries',
  {
    id: serial('id').primaryKey(),
    receivedAt: timestamp('received_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    /** How it came in: the call tracker sent it to the webhook, or the app read it from the API. */
    channel: text('channel', { enum: ['webhook', 'api'] }).notNull(),
    /** What was asked for or posted to, e.g. `GET /v1/calls?since=…` or `POST /api/webhooks/call-tracker`. */
    request: text('request').notNull(),
    /** The HTTP status the API answered with; null for webhooks. */
    httpStatus: integer('http_status'),
    /** The webhook's signature header, as received. */
    signature: text('signature'),
    /** The body, byte for byte as received. */
    body: bytea('body').notNull(),
    /** The body's Content-Type header, as received, so the body can be read as what it is. */
    contentType: text('content_type'),
    /** Whether the app took it in. A refused delivery is kept but makes no Message. */
    accepted: boolean('accepted').notNull(),
    /** Why it was refused. */
    refusal: text('refusal'),
  },
  (t) => [index('deliveries_received_at').on(t.receivedAt)],
)

export const messages = pgTable(
  'messages',
  {
    /** The call tracker's own id, so a call that arrives twice is one Message. */
    id: text('id').primaryKey(),
    kind: text('kind', { enum: ['call', 'text'] }).notNull(),
    companyId: text('company_id').notNull(),
    trackingNumber: text('tracking_number').notNull(),
    source: text('source').notNull(),
    contactNumber: text('contact_number').notNull(),
    contactName: text('contact_name'),
    direction: text('direction', { enum: ['inbound', 'outbound'] }).notNull(),
    /** Calls only. */
    status: text('status', { enum: ['answered', 'missed'] }),
    occurredAt: timestamp('occurred_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** Calls only: when the call ended and the call tracker listed it. */
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'date' }),
    durationSeconds: integer('duration_seconds'),
    hasRecording: boolean('has_recording').notNull(),
    /** Texts only. */
    body: text('body'),
    /** The delivery this version of the Message came from. */
    deliveryId: integer('delivery_id')
      .notNull()
      .references(() => deliveries.id),
    channel: text('channel', { enum: ['webhook', 'api'] }).notNull(),
  },
  (t) => [index('messages_occurred_at').on(t.occurredAt)],
)

/** Each recording, copied from the call tracker into the app's own storage. */
export const recordings = pgTable('recordings', {
  callId: text('call_id').primaryKey(),
  contentType: text('content_type').notNull(),
  audio: bytea('audio').notNull(),
  copiedAt: timestamp('copied_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
})
