// A client's Leads and a Lead's conversation. Every function here acts as the signed-in staff member, so
// row level security keeps it to their agency.
import { periodStart } from '../domain/activity.ts'
import { inTimeOrder, leadCounts, leadRow } from '../domain/lead.ts'
import type { Conversation, LeadCounts, LeadRow } from '../domain/lead.ts'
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

export interface Leads {
  /** The period shown, from `since` up to `until`; both null when the agency has heard nothing yet. */
  since: string | null
  until: string | null
  /** The Leads who called or texted in the period, the latest contact first. */
  rows: LeadRow[]
  counts: LeadCounts
}

const none: Leads = {
  since: null,
  until: null,
  rows: [],
  counts: leadCounts([]),
}

/** A client's Leads of the last 30 days, each in its one state. None for no client. */
export async function clientLeads(db: Db, clientId: string): Promise<Leads> {
  const until = uuid.test(clientId) ? await lastHeard(db) : null
  if (!until) return none
  const since = periodStart(until)
  const [leads, messages, numbers] = await Promise.all([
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
    sources(db),
  ])
  const byPerson = new Map<string, typeof messages>()
  for (const message of messages) {
    const known = byPerson.get(message.lead_number)
    if (known) known.push(message)
    else byPerson.set(message.lead_number, [message])
  }
  const rows = leads
    .map((lead) =>
      leadRow(
        lead,
        (byPerson.get(lead.number) ?? []).map((message) => {
          const common = {
            direction: message.direction,
            at: new Date(message.at).toISOString(),
            customerName: message.customer_name,
            source:
              numbers.get(
                `${message.connection_id}/${message.tracking_number}`,
              ) ?? null,
          }
          if (message.kind === 'text') return { ...common, kind: 'text' }
          if (message.status === null)
            throw new Error(`call ${message.id} has no status`)
          return { ...common, kind: 'call', status: message.status }
        }),
        since,
      ),
    )
    .filter((row) => row !== null)
    .sort(
      (a, b) =>
        Date.parse(b.latestAt) - Date.parse(a.latestAt) ||
        a.id.localeCompare(b.id),
    )
  return {
    since: since.toISOString(),
    until: until.toISOString(),
    rows,
    counts: leadCounts(rows),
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
