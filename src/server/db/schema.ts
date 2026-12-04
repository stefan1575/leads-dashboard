// The database's tables. `deliveries` keeps everything the call tracker sends,
// exactly as received; the database refuses to change or delete a row there
// (see the migration `deliveries_are_kept`). Messages are derived
// from deliveries and can always be rebuilt from them.

import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import type { HealthPart, HealthStatus } from '#/domain/health'
import type {
  Channel,
  DomainRole,
  JobsAccess,
  MessageKind,
  SetupHistoryField,
  SetupValue,
} from '#/domain/setup'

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
  (t) => [
    index('messages_occurred_at').on(t.occurredAt),
    index('messages_company_id').on(t.companyId),
  ],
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

/**
 * The agency's clients and their business details. A client is never deleted:
 * one the agency no longer serves is marked inactive. Part of a client's
 * setup: only `writeSetup` writes it, and every change is in `setup_history`.
 */
export const clients = pgTable(
  'clients',
  {
    id: serial('id').primaryKey(),
    /** Trimmed, with single spaces; no two clients share a name, whatever the case. */
    name: text('name').notNull(),
    active: boolean('active').notNull().default(true),
    /** What the business does, e.g. Plumbing. */
    trade: text('trade').notNull().default(''),
    /** Where it works, e.g. North Austin and Round Rock. */
    serviceArea: text('service_area').notNull().default(''),
    /** Its websites, in the order given. */
    sites: text('sites')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    ownerName: text('owner_name').notNull().default(''),
    addedAt: timestamp('added_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    addedBy: integer('added_by').references(() => staff.id),
  },
  (t) => [uniqueIndex('clients_name_unique').on(sql`lower(${t.name})`)],
)

/**
 * Which client each call tracker company belongs to. A company is linked to at
 * most one client; a Message's client is its company's client, so a company
 * with no row here has its Messages in Unassigned. Linking and unlinking
 * change only this table, never a Message.
 */
export const companyLinks = pgTable('company_links', {
  /** The call tracker's own id for the company. */
  companyId: text('company_id').primaryKey(),
  clientId: integer('client_id')
    .notNull()
    .references(() => clients.id),
  linkedAt: timestamp('linked_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  linkedBy: integer('linked_by').references(() => staff.id),
})

/**
 * One Lead per person per client: a client and a phone number in one form
 * (E.164), which the database holds as unique. A Message joins a Lead by that
 * pair and nothing else: its company's client, and its contact number in the
 * same form. Its state is worked out from those Messages, not kept here.
 */
export const leads = pgTable(
  'leads',
  {
    id: serial('id').primaryKey(),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    /** E.164, as `personNumber` writes it. */
    number: text('number').notNull(),
    madeAt: timestamp('made_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('leads_client_number').on(t.clientId, t.number)],
)

/**
 * What staff type by hand about each of a client's tracking numbers: where it
 * is shown and which number it rings. The numbers themselves are the call
 * tracker's, read from its newest list, and never typed in. Part of a
 * client's setup: only `writeSetup` writes it.
 */
export const numberSetup = pgTable(
  'number_setup',
  {
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    /** The call tracker's own id for the number. */
    numberId: text('number_id').notNull(),
    /** Each place the number is shown, e.g. Google Ads, Truck wrap. */
    shownWhere: text('shown_where')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The number it rings, in E.164 when it reads as one; empty when not given. */
    ringsTo: text('rings_to').notNull().default(''),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.numberId] })],
)

/**
 * Who should get a client's messages, each with how and which kinds; with no
 * client, a Global recipient, who gets every client's. A record only: the app
 * sends nothing to anyone. Part of a client's setup: only `writeSetup` writes it.
 */
export const recipients = pgTable('recipients', {
  id: serial('id').primaryKey(),
  /** Null for a Global recipient. */
  clientId: integer('client_id').references(() => clients.id),
  name: text('name').notNull(),
  channel: text('channel').$type<Channel>().notNull(),
  /** An email address in lower case, or a phone number in E.164. */
  address: text('address').notNull(),
  kinds: text('kinds').array().$type<Array<MessageKind>>().notNull(),
  on: boolean('on').notNull().default(true),
})

/**
 * The Global recipients switched off for one client: a row here means that
 * client's messages are not for them, while every other client's still are.
 * Part of a client's setup: only `writeSetup` writes it.
 */
export const globalRecipientsOff = pgTable(
  'global_recipients_off',
  {
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    recipientId: integer('recipient_id')
      .notNull()
      .references(() => recipients.id),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.recipientId] })],
)

/** A client's domains. Part of its setup: only `writeSetup` writes it. */
export const domains = pgTable(
  'domains',
  {
    id: serial('id').primaryKey(),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    /** In lower case, e.g. example-plumbing.test; no client has one twice. */
    name: text('name').notNull(),
    role: text('role').$type<DomainRole>().notNull(),
    owner: text('owner').notNull().default(''),
    /** Who controls its DNS. */
    dns: text('dns').notNull().default(''),
    /** Where its mail is hosted. */
    mail: text('mail').notNull().default(''),
  },
  (t) => [uniqueIndex('domains_client_name').on(t.clientId, t.name)],
)

/**
 * Which jobs system a client uses and how its jobs can be read. Its key is
 * kept to read the jobs with, and never leaves the server: no page's data
 * carries it. Part of a client's setup: only `writeSetup` writes it.
 */
export const jobsSystems = pgTable('jobs_systems', {
  clientId: integer('client_id')
    .primaryKey()
    .references(() => clients.id),
  system: text('system').notNull().default(''),
  access: text('access').$type<JobsAccess | ''>().notNull().default(''),
  key: text('key'),
  keySetAt: timestamp('key_set_at', { withTimezone: true, mode: 'date' }),
})

/**
 * Every change to a client's setup, or, with no client, to the Global
 * recipients: who made it, when, and the value before and after. Written
 * only by `writeSetup`, in the same transaction as the change; the database
 * refuses to change or delete a row here.
 */
export const setupHistory = pgTable(
  'setup_history',
  {
    id: serial('id').primaryKey(),
    /** Null for a change to the Global recipients. */
    clientId: integer('client_id').references(() => clients.id),
    at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull(),
    /** Who made it; null for a change made outside the app's pages. */
    by: integer('by').references(() => staff.id),
    /** Which part of the setup, e.g. `name` or `shownWhere`. */
    field: text('field').$type<SetupHistoryField>().notNull(),
    /** For a number's part: the call tracker's id for it, and the number as it was then. */
    numberId: text('number_id'),
    number: text('number'),
    /** For a recipient's or a domain's part: which one, as it was then. */
    item: text('item'),
    /** Null before: the client, a recipient or a domain was added. */
    before: jsonb('before').$type<SetupValue>(),
    after: jsonb('after').$type<SetupValue>().notNull(),
  },
  (t) => [index('setup_history_client').on(t.clientId, t.at)],
)

/**
 * Each part of the chain between the call tracker and the app as the newest
 * check left it: its status, when it was last tried, what it saw (secrets
 * masked), and while failing, since when.
 */
export const healthParts = pgTable('health_parts', {
  part: text('part').$type<HealthPart>().primaryKey(),
  status: text('status').$type<HealthStatus>().notNull(),
  checkedAt: timestamp('checked_at', { withTimezone: true, mode: 'date' }),
  message: text('message').notNull(),
  since: timestamp('since', { withTimezone: true, mode: 'date' }),
})

/** Every change of a part's status, with what the check saw then. */
export const healthChanges = pgTable(
  'health_changes',
  {
    id: serial('id').primaryKey(),
    part: text('part').$type<HealthPart>().notNull(),
    at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull(),
    /** Null when the part had never been checked. */
    from: text('from').$type<HealthStatus>(),
    to: text('to').$type<HealthStatus>().notNull(),
    message: text('message').notNull(),
  },
  (t) => [index('health_changes_at').on(t.at)],
)
