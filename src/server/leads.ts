// A client's Leads and a Lead's conversation. Every function here acts as the signed-in staff member, so
// row level security keeps it to their agency.
import { periodStart } from '../domain/activity.ts'
import { inTimeOrder, periodLeads } from '../domain/lead.ts'
import type { Conversation, LeadTouch, PeriodLeads } from '../domain/lead.ts'
import type { RecordingTries } from '../domain/recording.ts'
import type { Db } from '../lib/db.ts'
import {
  activityItem,
  companyNames,
  lastHeard,
  recordingTries,
  sources,
  uuid,
} from './activity.ts'
import { everyRow } from './db.ts'

/** A client's Leads of the period with their counts and analytics, from one read. */
export interface Leads extends PeriodLeads {
  /** The period shown, from `since` up to `until`; both null when the agency has heard nothing yet. */
  since: string | null
  until: string | null
}

const none: Leads = {
  since: null,
  until: null,
  ...periodLeads([], new Date(0), new Date(0)),
  weeks: [],
}

/** A client's Leads of the last 30 days, each in its one state, with their analytics. None for no client. */
export async function clientLeads(db: Db, clientId: string): Promise<Leads> {
  const until = uuid.test(clientId) ? await lastHeard(db) : null
  if (!until) return none
  const since = periodStart(until)
  const { period } = await periodOf(
    db,
    clientId,
    since,
    until,
    await sources(db),
  )
  return { since: since.toISOString(), until: until.toISOString(), ...period }
}

/** A client's Leads of the period, and when its latest call or text from a person came in. */
export interface ClientPeriod {
  period: PeriodLeads
  /** At any time, not only in the period; null when no person ever called or texted the client. */
  latestFromPeople: string | null
}

/**
 * A client's Leads from `since` up to `until`, from all its Leads and calls and texts. `numbers` is each
 * tracking number's Source, by connection and number. Its Leads page and the Dashboard both read this.
 */
export async function periodOf(
  db: Db,
  clientId: string,
  since: Date,
  until: Date,
  numbers: Map<string, string>,
): Promise<ClientPeriod> {
  const [leads, messages] = await Promise.all([
    everyRow((from, to) =>
      db
        .from('leads')
        .select('id, number')
        .eq('client_id', clientId)
        .order('id')
        .range(from, to),
    ),
    everyRow((from, to) =>
      db
        .rpc('client_messages', { client_id: clientId })
        .select(
          'id, kind, direction, status, at, customer_name, lead_number, connection_id, tracking_number',
        )
        .order('at')
        .order('id')
        .range(from, to),
    ),
  ])
  const byPerson = new Map<string, typeof messages>()
  for (const message of messages) {
    const known = byPerson.get(message.lead_number)
    if (known) known.push(message)
    else byPerson.set(message.lead_number, [message])
  }
  const people = leads.map((lead) => ({
    lead,
    touches: (byPerson.get(lead.number) ?? []).map((message): LeadTouch => {
      const common = {
        direction: message.direction,
        at: new Date(message.at).toISOString(),
        customerName: message.customer_name,
        source:
          numbers.get(`${message.connection_id}/${message.tracking_number}`) ??
          null,
      }
      if (message.kind === 'text') return { ...common, kind: 'text' }
      if (message.status === null)
        throw new Error(`call ${message.id} has no status`)
      return { ...common, kind: 'call', status: message.status }
    }),
  }))
  const latest = messages.findLast((message) => message.direction === 'inbound')
  return {
    period: periodLeads(people, since, until),
    latestFromPeople: latest ? new Date(latest.at).toISOString() : null,
  }
}

export interface LeadConversation {
  id: string
  /** The person's number in E.164. */
  number: string
  /** The newest name the call tracker gave the person, if any. */
  name: string | null
  /** Every call and text with the person, both ways, oldest first. */
  items: Conversation
}

/** A Lead of the client with its whole conversation, or null when the client has no such Lead. */
export async function leadConversation(
  db: Db,
  clientId: string,
  leadId: string,
): Promise<LeadConversation | null> {
  if (!uuid.test(clientId) || !uuid.test(leadId)) return null
  const { data: lead, error } = await db
    .from('leads')
    .select('id, number')
    .eq('id', leadId)
    .eq('client_id', clientId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!lead) return null
  const messages = await everyRow((from, to) =>
    db
      .rpc('lead_messages', { lead_id: leadId })
      .order('at')
      .order('id')
      .range(from, to),
  )
  const first = messages[0]
  const [tries, names, numbers] = await Promise.all([
    first
      ? recordingTries(db, clientId, first.at)
      : Promise.resolve(new Map<string, RecordingTries>()),
    companyNames(db),
    sources(db),
  ])
  const items = inTimeOrder(
    messages.map((row) => activityItem(row, names, numbers, tries)),
  )
  return {
    id: lead.id,
    number: lead.number,
    name:
      items.findLast((item) => item.customerName !== null)?.customerName ??
      null,
    items,
  }
}
