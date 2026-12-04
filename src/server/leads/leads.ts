// A client's Leads: one per person, by the client and the person's number in
// one form. A Lead's row is made the first time its client's Leads are read
// with a Message of theirs; its state, dates and Source are worked out from
// its Messages each time, so they are never out of date.

import { and, asc, eq } from 'drizzle-orm'

import { isNew, leadState, personNumber } from '#/domain/lead'
import { schema } from '#/server/db/database'
import { messageRows } from '#/server/clients/clients'
import type { ReachOut } from '#/domain/analytics'
import type { LeadState } from '#/domain/lead'
import type { MessageRow } from '#/server/clients/clients'
import type { Database } from '#/server/db/database'

type Message = typeof schema.messages.$inferSelect

export interface LeadRow {
  id: number
  /** E.164. */
  number: string
  /** The newest name the call tracker gave them, if any. */
  name: string | null
  state: LeadState
  /** The Source of their first call or text to the client, else of the first with it. */
  source: string
  /** Their first call or text with the client, ISO 8601. */
  firstAt: string
  /** Their first call or text to the client, ISO 8601; null when only the client has called or texted them. */
  firstInAt: string | null
  /** Their latest call or text with the client, ISO 8601. */
  latestAt: string
  /** Their first call or text to the client is in the period. */
  isNew: boolean
}

/** Every Message of a client's, oldest first. */
async function clientMessages(
  db: Database,
  clientId: number,
): Promise<Array<Message>> {
  const rows = await db
    .select({ message: schema.messages })
    .from(schema.messages)
    .innerJoin(
      schema.companyLinks,
      eq(schema.companyLinks.companyId, schema.messages.companyId),
    )
    .where(eq(schema.companyLinks.clientId, clientId))
    .orderBy(asc(schema.messages.occurredAt), asc(schema.messages.id))
  return rows.map(({ message }) => message)
}

/** A client's Messages, by the person's number in one form, each oldest first. */
function byPerson(
  messages: ReadonlyArray<Message>,
): Map<string, Array<Message>> {
  const people = new Map<string, Array<Message>>()
  for (const message of messages) {
    const number = personNumber(message.contactNumber)
    const theirs = people.get(number)
    if (theirs === undefined) people.set(number, [message])
    else theirs.push(message)
  }
  return people
}

const touch = (message: Message) => ({
  kind: message.kind,
  direction: message.direction,
  status: message.status,
  occurredAt: message.occurredAt.toISOString(),
})

/**
 * Makes the Lead of each of these people at a client unless there is one, and
 * returns the id of each. Two reads at once make one Lead: the database holds
 * a client and number as unique.
 */
async function makeLeads(
  db: Database,
  clientId: number,
  numbers: ReadonlyArray<string>,
): Promise<Map<string, number>> {
  if (numbers.length > 0)
    await db
      .insert(schema.leads)
      .values(numbers.map((number) => ({ clientId, number })))
      .onConflictDoNothing({
        target: [schema.leads.clientId, schema.leads.number],
      })
  const rows = await db
    .select({ id: schema.leads.id, number: schema.leads.number })
    .from(schema.leads)
    .where(eq(schema.leads.clientId, clientId))
  return new Map(rows.map((row) => [row.number, row.id]))
}

/**
 * A client's Leads of the period: one per person who called or texted the
 * client since `since`, latest first. Someone the client only called or texted
 * since then is not one of them. Their state counts every call and text with
 * the client, both ways and of any date, so a reply by the client is contact.
 */
export async function leadsOf(
  db: Database,
  clientId: number,
  since: Date,
): Promise<Array<LeadRow>> {
  return leadsAmong(db, clientId, await clientMessages(db, clientId), since)
}

/** A client's Leads of the period, from its Messages, oldest first. */
async function leadsAmong(
  db: Database,
  clientId: number,
  all: ReadonlyArray<Message>,
  since: Date,
): Promise<Array<LeadRow>> {
  const people = [...byPerson(all)].filter(([, messages]) =>
    messages.some((message) => reachesOutSince(message, since)),
  )
  const ids = await makeLeads(
    db,
    clientId,
    people.map(([number]) => number),
  )
  return people
    .flatMap(([number, messages]) => {
      const id = ids.get(number)
      return id === undefined ? [] : [leadRow(id, number, messages, since)]
    })
    .sort((a, b) => b.latestAt.localeCompare(a.latestAt) || a.id - b.id)
}

/** A Lead as it is listed, from their Messages, oldest first. They have at least one. */
function leadRow(
  id: number,
  number: string,
  messages: ReadonlyArray<Message>,
  since: Date,
): LeadRow {
  const [first] = messages
  const latest = messages.at(-1)
  if (first === undefined || latest === undefined)
    throw new Error('a Lead without calls or texts')
  const firstIn = messages.find((m) => m.direction === 'inbound')
  return {
    id,
    number,
    name: messages.reduce<string | null>(
      (newest, m) => m.contactName ?? newest,
      null,
    ),
    state: leadState(messages.map(touch)),
    source: (firstIn ?? first).source,
    firstAt: first.occurredAt.toISOString(),
    firstInAt: firstIn?.occurredAt.toISOString() ?? null,
    latestAt: latest.occurredAt.toISOString(),
    isNew:
      firstIn !== undefined && isNew(firstIn.occurredAt.toISOString(), since),
  }
}

/**
 * One Lead of a client's and their conversation: every call and text between
 * them and the client, oldest first. Null when the client has no such Lead.
 */
export async function conversationOf(
  db: Database,
  clientId: number,
  leadId: number,
  since: Date,
): Promise<{ lead: LeadRow; messages: Array<MessageRow> } | null> {
  const [lead] = await db
    .select()
    .from(schema.leads)
    .where(
      and(eq(schema.leads.id, leadId), eq(schema.leads.clientId, clientId)),
    )
  if (lead === undefined) return null
  const theirs =
    byPerson(await clientMessages(db, clientId)).get(lead.number) ?? []
  // A Lead whose company has since been unlinked has no Messages at the client any more.
  if (theirs.length === 0) return null
  return {
    lead: leadRow(lead.id, lead.number, theirs, since),
    messages: await messageRows(db, theirs),
  }
}

/** Whether a person called or texted the client by it, at or after `since`. */
const reachesOutSince = (message: Message, since: Date): boolean =>
  message.direction === 'inbound' &&
  message.occurredAt.getTime() >= since.getTime()

/** A client's Leads of the period and its people reaching out since `chartFrom`, from one read of its Messages. */
export interface LeadsAndReachOuts {
  leads: Array<LeadRow>
  reachOuts: Array<ReachOut>
}

/**
 * A client's Leads of the period since `since`, as `leadsOf` lists them, and
 * every time a person called or texted it since `chartFrom`, oldest first: who,
 * by their number in one form, and when. Both come from one read, so they
 * agree. The client's own calls and texts are not reaching out.
 */
export async function leadsAndReachOutsOf(
  db: Database,
  clientId: number,
  since: Date,
  chartFrom: Date,
): Promise<LeadsAndReachOuts> {
  const all = await clientMessages(db, clientId)
  return {
    leads: await leadsAmong(db, clientId, all, since),
    reachOuts: all
      .filter((message) => reachesOutSince(message, chartFrom))
      .map((message) => ({
        person: personNumber(message.contactNumber),
        occurredAt: message.occurredAt.toISOString(),
      })),
  }
}
