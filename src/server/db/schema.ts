// The database's tables. `deliveries` keeps everything the call tracker sends,
// exactly as received; the database refuses to change or delete a row there
// (see the migration `deliveries_are_kept`). Messages are derived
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

/**
 * Each call's recording, in the app's own storage: the accepted delivery that
 * holds its audio, exactly as received. Derived from deliveries like Messages.
 */
export const recordings = pgTable('recordings', {
  callId: text('call_id').primaryKey(),
  deliveryId: integer('delivery_id')
    .notNull()
    .references(() => deliveries.id),
})

/** The agency's staff: the only people who can get in. A removed person is kept, with when. */
export const staff = pgTable('staff', {
  id: serial('id').primaryKey(),
  /** In one form: trimmed and in lower case. */
  email: text('email').notNull().unique(),
  addedAt: timestamp('added_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  /** Who added them; null for one added by the `add-staff` command. */
  addedBy: integer('added_by'),
  removedAt: timestamp('removed_at', { withTimezone: true, mode: 'date' }),
})

/** One-time sign-in links. Only a hash of each link's secret is kept. */
export const signInLinks = pgTable('sign_in_links', {
  tokenHash: text('token_hash').primaryKey(),
  staffId: integer('staff_id')
    .notNull()
    .references(() => staff.id),
  madeAt: timestamp('made_at', { withTimezone: true, mode: 'date' }).notNull(),
  expiresAt: timestamp('expires_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
})

/** Who is signed in where. Only a hash of each sign-in's secret is kept. */
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  staffId: integer('staff_id')
    .notNull()
    .references(() => staff.id),
  signedInAt: timestamp('signed_in_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
  expiresAt: timestamp('expires_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
})
