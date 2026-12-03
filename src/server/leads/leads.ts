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
  /** The Source of their first call or text. */
  source: string
  /** Their first call or text with the client, ISO 8601. */
  firstAt: string
  /** Their latest call or text with the client, ISO 8601. */
  latestAt: string
  /** Their first call or text with the client is in the period. */
  isNew: boolean
  /** They called or texted the client in the period. */
  reachedOut: boolean
  /** The first time they called or texted the client is in the period. */
  newlyReachedOut: boolean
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
 * A client's Leads: one per person who called or texted, or was called or
 * texted, since `since`, latest first. Their state and first contact count
 * every call and text with the client, not only those in the period.
 */
export async function leadsOf(
  db: Database,
  clientId: number,
  since: Date,
): Promise<Array<LeadRow>> {
  const people = [...byPerson(await clientMessages(db, clientId))].filter(
    ([, messages]) =>
      (messages.at(-1)?.occurredAt.getTime() ?? 0) >= since.getTime(),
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
  const firstAt = first.occurredAt.toISOString()
  const inbound = messages.filter((m) => m.direction === 'inbound')
  const firstInbound = inbound[0]
  return {
    id,
    number,
    name: messages.reduce<string | null>(
      (newest, m) => m.contactName ?? newest,
      null,
    ),
    state: leadState(messages.map(touch)),
    source: first.source,
    firstAt,
    latestAt: latest.occurredAt.toISOString(),
    isNew: isNew(firstAt, since),
    reachedOut: inbound.some((m) => m.occurredAt.getTime() >= since.getTime()),
    newlyReachedOut:
      firstInbound !== undefined &&
      isNew(firstInbound.occurredAt.toISOString(), since),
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

/**
 * Every time a person called or texted a client since `since`, oldest first:
 * who, by their number in one form, and when. The client's own calls and
 * texts to them are not reaching out.
 */
export async function reachOutsOf(
  db: Database,
  clientId: number,
  since: Date,
): Promise<Array<ReachOut>> {
  return (await clientMessages(db, clientId))
    .filter(
      (message) =>
        message.direction === 'inbound' &&
        message.occurredAt.getTime() >= since.getTime(),
    )
    .map((message) => ({
      person: personNumber(message.contactNumber),
      occurredAt: message.occurredAt.toISOString(),
    }))
}
