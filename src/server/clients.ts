// An agency's clients, the call tracker companies linked to them, and the calls and texts that belong to
// no client yet. Every function here acts as the signed-in staff member, so row level security keeps it
// to their agency.
import { clientName } from '../domain/client.ts'
import type { ClientSummary } from '../domain/client.ts'
import type { ListedMessage } from '../domain/message.ts'
import type { Database } from '../database.types.ts'
import type { Db } from '../lib/db.ts'
import { everyRow } from './db.ts'

/** Why a change to a client can't be made, said to the staff member who tried. */
export class ClientRefused extends Error {}

type MessageRow = Database['public']['Tables']['messages']['Row']

/** A call tracker company, with the client it is linked to and how many calls and texts it has. */
export interface CompanySummary {
  connectionId: string
  companyId: string
  /** Null for a company seen in a call or text but not yet in the call tracker's listing. */
  name: string | null
  clientId: string | null
  calls: number
  texts: number
}

/** How many calls and texts a page lists. */
export const shownMessages = 200

export interface MessagePage {
  /** How many there are in all. */
  total: number
  /** Which page this is, from 1 for the newest. */
  number: number
  /** How many pages there are, at least 1. */
  pages: number
  /** This page's calls and texts, newest first, up to `shownMessages`. */
  messages: ListedMessage[]
}

/** The rows a page number covers, for `range`. A number below 1 or not whole is page 1. */
function rowsOf(number: number): { from: number; to: number; number: number } {
  const whole = Number.isSafeInteger(number) && number >= 1 ? number : 1
  const from = (whole - 1) * shownMessages
  return { from, to: from + shownMessages - 1, number: whole }
}

function failed(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

const uniqueViolation = '23505'

function named(typed: string): string {
  const name = clientName(typed)
  if (name === null) throw new ClientRefused('A client needs a name.')
  if (name.length > 200)
    throw new ClientRefused('A client’s name is at most 200 characters.')
  return name
}

function sameName(name: string): ClientRefused {
  return new ClientRefused(`There is already a client named “${name}”.`)
}

/** Every client of the agency, by name. */
export async function listClients(db: Db): Promise<ClientSummary[]> {
  const clients = await everyRow((from, to) =>
    db.from('clients').select('id, name, active').order('id').range(from, to),
  )
  const links = await companyLinks(db)
  const names = await companyNames(db)
  return clients
    .map((client) => ({
      id: client.id,
      name: client.name,
      active: client.active,
      companies: links
        .filter((link) => link.client_id === client.id)
        .map(
          (link) =>
            names.get(`${link.connection_id}/${link.company_id}`) ??
            link.company_id,
        )
        .sort(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
}

export async function addClient(
  db: Db,
  agencyId: string,
  typed: string,
): Promise<ClientSummary> {
  const name = named(typed)
  const { data, error } = await db
    .from('clients')
    .insert({ agency_id: agencyId, name })
    .select('id, name, active')
    .single()
  if (error?.code === uniqueViolation) throw sameName(name)
  failed(error)
  if (!data) throw new Error('the new client was not returned')
  return { ...data, companies: [] }
}

async function changeClient(
  db: Db,
  clientId: string,
  change: { name?: string; active?: boolean },
): Promise<void> {
  const { data, error } = await db
    .from('clients')
    .update(change)
    .eq('id', clientId)
    .select('id')
    .maybeSingle()
  if (error?.code === uniqueViolation && change.name)
    throw sameName(change.name)
  failed(error)
  if (!data) throw new ClientRefused('That client is not this agency’s.')
}

export async function renameClient(
  db: Db,
  clientId: string,
  typed: string,
): Promise<void> {
  await changeClient(db, clientId, { name: named(typed) })
}

/** Marks a client inactive, or active again. Its companies stay linked, and nothing it had is lost. */
export async function setClientActive(
  db: Db,
  clientId: string,
  active: boolean,
): Promise<void> {
  await changeClient(db, clientId, { active })
}

/** Every company the agency's call trackers have listed or sent a call or text from, by name. */
export async function listCompanies(db: Db): Promise<CompanySummary[]> {
  const companies = await everyRow((from, to) =>
    db
      .from('companies')
      .select('connection_id, tracker_id, name')
      .order('connection_id')
      .order('tracker_id')
      .range(from, to),
  )
  const links = await companyLinks(db)
  const counts = await everyRow((from, to) =>
    db
      .rpc('company_message_counts')
      .order('connection_id')
      .order('company_id')
      .range(from, to),
  )
  const found = new Map<string, CompanySummary>()
  const at = (connectionId: string, companyId: string): CompanySummary => {
    const key = `${connectionId}/${companyId}`
    const known = found.get(key)
    if (known) return known
    const made: CompanySummary = {
      connectionId,
      companyId,
      name: null,
      clientId: null,
      calls: 0,
      texts: 0,
    }
    found.set(key, made)
    return made
  }
  for (const company of companies)
    at(company.connection_id, company.tracker_id).name = company.name
  for (const count of counts) {
    const company = at(count.connection_id, count.company_id)
    company.calls = count.calls
    company.texts = count.texts
  }
  for (const link of links)
    at(link.connection_id, link.company_id).clientId = link.client_id
  return [...found.values()].sort(
    (a, b) =>
      (a.name ?? '￿').localeCompare(b.name ?? '￿', 'en', {
        sensitivity: 'base',
      }) || a.companyId.localeCompare(b.companyId),
  )
}

/**
 * Links a call tracker company to a client, replacing any client it had, or unlinks it when `clientId`
 * is null. Its calls and texts are the client's from then on; none is copied, moved or lost.
 */
export async function linkCompany(
  db: Db,
  agencyId: string,
  company: { connectionId: string; companyId: string },
  clientId: string | null,
): Promise<void> {
  if (clientId === null) {
    const { error } = await db
      .from('company_links')
      .delete()
      .eq('connection_id', company.connectionId)
      .eq('company_id', company.companyId)
    failed(error)
    return
  }
  const client = await db
    .from('clients')
    .select('active')
    .eq('id', clientId)
    .maybeSingle()
  failed(client.error)
  if (!client.data) throw new ClientRefused('That client is not this agency’s.')
  if (!client.data.active)
    throw new ClientRefused('Mark the client active before linking a company.')
  const { error } = await db.from('company_links').upsert(
    {
      agency_id: agencyId,
      connection_id: company.connectionId,
      company_id: company.companyId,
      client_id: clientId,
    },
    { onConflict: 'connection_id,company_id' },
  )
  // A company of another agency's connection fails the foreign key or row level security.
  if (error) throw new ClientRefused('That company is not this agency’s.')
}

/** Every company link of the agency. */
function companyLinks(db: Db) {
  return everyRow((from, to) =>
    db
      .from('company_links')
      .select('client_id, connection_id, company_id')
      .order('connection_id')
      .order('company_id')
      .range(from, to),
  )
}

async function companyNames(db: Db): Promise<Map<string, string>> {
  const companies = await everyRow((from, to) =>
    db
      .from('companies')
      .select('connection_id, tracker_id, name')
      .order('connection_id')
      .order('tracker_id')
      .range(from, to),
  )
  return new Map(
    companies.map((company) => [
      `${company.connection_id}/${company.tracker_id}`,
      company.name,
    ]),
  )
}

function listed(row: MessageRow, names: Map<string, string>): ListedMessage {
  const common = {
    id: row.id,
    trackerId: row.tracker_id,
    companyId: row.company_id,
    companyName: names.get(`${row.connection_id}/${row.company_id}`) ?? null,
    trackingNumber: row.tracking_number,
    customerNumber: row.customer_number,
    customerName: row.customer_name,
    direction: row.direction,
    at: new Date(row.at).toISOString(),
  }
  if (row.kind === 'text')
    return { ...common, kind: 'text', body: row.body ?? '' }
  if (row.status === null || row.duration_seconds === null)
    throw new Error(`call ${row.tracker_id} has no status or duration`)
  return {
    ...common,
    kind: 'call',
    status: row.status,
    durationSeconds: row.duration_seconds,
    recordingUrl: row.recording_url,
  }
}

async function page(
  db: Db,
  number: number,
  asked: PromiseLike<{
    data: MessageRow[] | null
    error: { message: string } | null
    count: number | null
  }>,
): Promise<MessagePage> {
  const { data, error, count } = await asked
  failed(error)
  const names = await companyNames(db)
  const total = count ?? 0
  return {
    total,
    number,
    pages: Math.max(1, Math.ceil(total / shownMessages)),
    messages: (data ?? []).map((row) => listed(row, names)),
  }
}

/** One page of the calls and texts whose company has no client, newest first. */
export function unassignedMessages(
  db: Db,
  number: number,
): Promise<MessagePage> {
  const rows = rowsOf(number)
  return page(
    db,
    rows.number,
    db
      .rpc('unassigned_messages', {}, { count: 'exact' })
      .range(rows.from, rows.to),
  )
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** One page of a client's calls and texts: those of every company linked to it, newest first. None for no client. */
export async function clientMessages(
  db: Db,
  clientId: string,
  number: number,
): Promise<MessagePage> {
  const rows = rowsOf(number)
  if (!uuid.test(clientId))
    return { total: 0, number: rows.number, pages: 1, messages: [] }
  return page(
    db,
    rows.number,
    db
      .rpc('client_messages', { client_id: clientId }, { count: 'exact' })
      .range(rows.from, rows.to),
  )
}
