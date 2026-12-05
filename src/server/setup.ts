// A client's setup: its business details, its numbers with where each is shown and which number it rings,
// who gets its messages, its domains, its jobs system, and the history of every change. Every change goes
// through `changeSetup`, which calls the database's one writer of these tables, change_client_setup, or for
// the agency's Global recipients `changeGlobalRecipients` and change_global_recipients; each records who,
// when, and the value before and after. No role may write the tables any other way. Every function here
// acts as the signed-in staff member. Nothing here sends anyone a message: recipients are a record.
import { clientName } from '../domain/client.ts'
import {
  domainName,
  isDomainRole,
  isJobsAccess,
  isMessageKind,
  isSetupField,
  listOf,
  messageKinds,
  oneLine,
  recipientAddress,
  setupValue,
} from '../domain/setup.ts'
import type {
  ClientDetails,
  ClientSetup,
  Domain,
  DomainChange,
  DomainFields,
  GlobalRecipient,
  GlobalSetup,
  NumberSetup,
  Recipient,
  RecipientChange,
  RecipientFields,
  SetupChange,
  SetupChanges,
} from '../domain/setup.ts'
import type { Json } from '../database.types.ts'
import type { Db } from '../lib/db.ts'
import { uuid } from './activity.ts'
import { everyRow } from './db.ts'

/** Why a change to a client can't be made, said to the staff member who tried. */
export class ClientRefused extends Error {}

const uniqueViolation = '23505'

function failed(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

function named(typed: string): string {
  const name = clientName(typed)
  if (name === null) throw new ClientRefused('A client needs a name.')
  if (name.length > 200)
    throw new ClientRefused('A client’s name is at most 200 characters.')
  return name
}

function line(typed: string, what: string, most: number): string {
  const kept = oneLine(typed)
  if (kept.length > most)
    throw new ClientRefused(`${what} is at most ${String(most)} characters.`)
  return kept
}

function list(typed: readonly string[], what: string): string[] {
  const kept = listOf(typed.join('\n'))
  if (kept.length > 50)
    throw new ClientRefused(`${what} lists at most 50 entries.`)
  for (const entry of kept)
    if (entry.length > 300)
      throw new ClientRefused(`Each of ${what} is at most 300 characters.`)
  return kept
}

function known(id: string, what: string): string {
  if (!uuid.test(id))
    throw new ClientRefused(`That ${what} isn’t here any more.`)
  return id
}

/** A recipient's fields as the database takes them, each in the one form it is kept in. */
function storedRecipient(
  fields: Partial<RecipientFields>,
): Record<string, Json> {
  const stored: Record<string, Json> = {}
  if (fields.name !== undefined) {
    const name = line(fields.name, 'A recipient’s name', 200)
    if (name === '') throw new ClientRefused('A recipient needs a name.')
    stored['name'] = name
  }
  if (fields.reachBy !== undefined || fields.address !== undefined) {
    if (fields.reachBy === undefined || fields.address === undefined)
      throw new Error('a recipient’s address and how to reach them go together')
    const address = recipientAddress(fields.reachBy, fields.address)
    if (address === null)
      throw new ClientRefused(
        fields.reachBy === 'email'
          ? `“${fields.address}” isn’t an email address.`
          : `“${fields.address}” isn’t a phone number.`,
      )
    stored['channel'] = fields.reachBy
    stored['address'] = address
  }
  if (fields.kinds !== undefined) {
    const kinds = messageKinds.filter((kind) => fields.kinds?.includes(kind))
    if (kinds.length === 0)
      throw new ClientRefused('A recipient gets at least one kind of message.')
    stored['kinds'] = kinds
  }
  if (fields.enabled !== undefined) stored['enabled'] = fields.enabled
  return stored
}

function storedRecipients(changes: readonly RecipientChange[]): Json[] {
  return changes.map((change) => {
    if ('add' in change) return storedRecipient(change.add)
    if ('remove' in change)
      return { id: known(change.remove, 'recipient'), remove: true }
    return {
      id: known(change.id, 'recipient'),
      ...storedRecipient(change.change),
    }
  })
}

function storedDomain(fields: Partial<DomainFields>): Record<string, Json> {
  const stored: Record<string, Json> = {}
  if (fields.name !== undefined) {
    const name = domainName(fields.name)
    if (name === null)
      throw new ClientRefused(
        `“${fields.name}” isn’t a domain such as example.com.`,
      )
    stored['name'] = name
  }
  if (fields.role !== undefined) stored['role'] = fields.role
  if (fields.owner !== undefined)
    stored['owner'] = line(fields.owner, 'Who owns a domain', 200)
  if (fields.dns !== undefined)
    stored['dns'] = line(fields.dns, 'Who controls its DNS', 200)
  if (fields.mail !== undefined)
    stored['mail'] = line(fields.mail, 'Where its mail is hosted', 200)
  return stored
}

function storedDomains(changes: readonly DomainChange[]): Json[] {
  return changes.map((change) => {
    if ('add' in change) return storedDomain(change.add)
    if ('remove' in change)
      return { id: known(change.remove, 'domain'), remove: true }
    return { id: known(change.id, 'domain'), ...storedDomain(change.change) }
  })
}

/** The changes as the database takes them, each value in the one form it is kept in. */
function asStored(changes: SetupChanges): Record<string, Json> {
  const stored: Record<string, Json> = {}
  const details = changes.details ?? {}
  if (details.name !== undefined) stored['name'] = named(details.name)
  if (details.active !== undefined) stored['active'] = details.active
  if (details.trade !== undefined)
    stored['trade'] = line(details.trade, 'The trade', 200)
  if (details.serviceArea !== undefined)
    stored['service_area'] = line(details.serviceArea, 'The service area', 500)
  if (details.ownerName !== undefined)
    stored['owner_name'] = line(details.ownerName, 'The owner’s name', 200)
  if (details.sites !== undefined)
    stored['sites'] = list(details.sites, 'Sites')
  if (changes.numbers !== undefined)
    stored['numbers'] = changes.numbers.map((change) => ({
      connection_id: change.connectionId,
      number: change.number,
      ...(change.shownWhere === undefined
        ? {}
        : { shown_where: list(change.shownWhere, 'Shown where') }),
      ...(change.ringsTo === undefined
        ? {}
        : { rings_to: line(change.ringsTo, 'Rings to', 100) }),
    }))
  if (changes.recipients !== undefined)
    stored['recipients'] = storedRecipients(changes.recipients)
  if (changes.globalRecipients !== undefined)
    stored['global_recipients'] = changes.globalRecipients.map((change) => ({
      recipient_id: known(change.recipientId, 'Global recipient'),
      enabled: change.onForClient,
    }))
  if (changes.domains !== undefined)
    stored['domains'] = storedDomains(changes.domains)
  const jobs = changes.jobs ?? {}
  if (jobs.system !== undefined)
    stored['jobs_system'] = line(jobs.system, 'The jobs system', 200)
  if (jobs.access !== undefined) stored['jobs_access'] = jobs.access
  if (jobs.key !== undefined) {
    const key = jobs.key.trim()
    if (key === '') throw new ClientRefused('Type the key to set it.')
    if (key.length > 2000)
      throw new ClientRefused('A key is at most 2000 characters.')
    stored['jobs_key'] = key
  }
  return stored
}

/** Makes `changes` to the agency's Global recipients, as made at `now`, and records each in History. */
export async function changeGlobalRecipients(
  db: Db,
  changes: readonly RecipientChange[],
  now: Date,
): Promise<void> {
  const { error } = await db.rpc('change_global_recipients', {
    changes: { recipients: storedRecipients(changes) },
    at: now.toISOString(),
  })
  if (error?.hint === 'refused') throw new ClientRefused(error.message)
  failed(error)
}

/** The agency's Global recipients, and the history of their changes. */
export async function readGlobalSetup(db: Db): Promise<GlobalSetup> {
  return {
    recipients: await recipientsOf(db, null),
    history: await history(db, null),
  }
}

/**
 * Makes `changes` to a client's setup, or adds a client when `clientId` is null, as made at `now`, and
 * records each value that changed in its history. Returns the client's id.
 */
export async function changeSetup(
  db: Db,
  clientId: string | null,
  changes: SetupChanges,
  now: Date,
): Promise<string> {
  if (clientId !== null && !uuid.test(clientId))
    throw new ClientRefused('That client is not this agency’s.')
  const stored = asStored(changes)
  const { data, error } = await db.rpc('change_client_setup', {
    changes: stored,
    at: now.toISOString(),
    // Left out, the function adds a client.
    ...(clientId === null ? {} : { client_id: clientId }),
  })
  if (error?.code === uniqueViolation)
    throw new ClientRefused(
      `There is already a client named “${typeof stored['name'] === 'string' ? stored['name'] : ''}”.`,
    )
  if (error?.hint === 'refused') throw new ClientRefused(error.message)
  failed(error)
  if (!data) throw new Error('the client’s id was not returned')
  return data
}

/** A client's setup: its details, the numbers of its linked companies, and its history. Null for no such client. */
export async function readSetup(
  db: Db,
  clientId: string,
): Promise<ClientSetup | null> {
  if (!uuid.test(clientId)) return null
  const client = await db
    .from('clients')
    .select(
      'id, name, active, trade, service_area, sites, owner_name, jobs_system, jobs_access, jobs_key_set',
    )
    .eq('id', clientId)
    .maybeSingle()
  failed(client.error)
  if (!client.data) return null
  const details: ClientDetails = {
    name: client.data.name,
    active: client.data.active,
    trade: client.data.trade,
    serviceArea: client.data.service_area,
    sites: client.data.sites,
    ownerName: client.data.owner_name,
  }
  const access = client.data.jobs_access
  return {
    clientId,
    details,
    numbers: await clientNumbers(db, clientId),
    recipients: await recipientsOf(db, clientId),
    globalRecipients: await globalRecipientsFor(db, clientId),
    domains: await domainsOf(db, clientId),
    jobs: {
      system: client.data.jobs_system,
      access: isJobsAccess(access) ? access : '',
      hasKey: client.data.jobs_key_set,
    },
    history: await history(db, clientId),
  }
}

/** The client's recipients, or the agency's Global ones for null, by name. */
async function recipientsOf(
  db: Db,
  clientId: string | null,
): Promise<Recipient[]> {
  const rows = await everyRow((from, to) =>
    db
      .from('recipients')
      .select('id, name, channel, address, kinds, enabled')
      // A client's, or with no client the agency's Global ones.
      .filter('client_id', clientId === null ? 'is' : 'eq', clientId)
      .order('name')
      .order('id')
      .range(from, to),
  )
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    reachBy: row.channel === 'text' ? 'text' : 'email',
    address: row.address,
    kinds: row.kinds.filter(isMessageKind),
    enabled: row.enabled,
  }))
}

/** The agency's Global recipients, each on unless switched off for this client. */
async function globalRecipientsFor(
  db: Db,
  clientId: string,
): Promise<GlobalRecipient[]> {
  const off = new Set(
    (
      await everyRow((from, to) =>
        db
          .from('global_recipient_offs')
          .select('recipient_id')
          .eq('client_id', clientId)
          .order('recipient_id')
          .range(from, to),
      )
    ).map((row) => row.recipient_id),
  )
  return (await recipientsOf(db, null)).map((recipient) => ({
    ...recipient,
    onForClient: !off.has(recipient.id),
  }))
}

/** The client's domains, by name. */
async function domainsOf(db: Db, clientId: string): Promise<Domain[]> {
  const rows = await everyRow((from, to) =>
    db
      .from('domains')
      .select('id, name, role, owner, dns, mail')
      .eq('client_id', clientId)
      .order('name')
      .range(from, to),
  )
  return rows.map((row) => {
    if (!isDomainRole(row.role))
      throw new Error(`domain ${row.id} has a role the app doesn't know`)
    return { ...row, role: row.role }
  })
}

/** Every tracking number the call tracker lists for the client's companies: active first, then by number. */
async function clientNumbers(db: Db, clientId: string): Promise<NumberSetup[]> {
  const links = await everyRow((from, to) =>
    db
      .from('company_links')
      .select('connection_id, company_id')
      .eq('client_id', clientId)
      .order('connection_id')
      .order('company_id')
      .range(from, to),
  )
  const found: NumberSetup[] = []
  for (const link of links) {
    const company = await db
      .from('companies')
      .select('name')
      .eq('connection_id', link.connection_id)
      .eq('tracker_id', link.company_id)
      .maybeSingle()
    failed(company.error)
    const numbers = await everyRow((from, to) =>
      db
        .from('tracking_numbers')
        .select('number, source, active')
        .eq('connection_id', link.connection_id)
        .eq('company_id', link.company_id)
        .order('number')
        .range(from, to),
    )
    const typed = new Map(
      (
        await everyRow((from, to) =>
          db
            .from('number_setups')
            .select('number, shown_where, rings_to')
            .eq('connection_id', link.connection_id)
            .in(
              'number',
              numbers.map((each) => each.number),
            )
            .order('number')
            .range(from, to),
        )
      ).map((setup) => [setup.number, setup]),
    )
    for (const number of numbers) {
      const setup = typed.get(number.number)
      found.push({
        connectionId: link.connection_id,
        number: number.number,
        source: number.source,
        companyName: company.data?.name ?? null,
        active: number.active,
        shownWhere: setup?.shown_where ?? [],
        ringsTo: setup?.rings_to ?? '',
      })
    }
  }
  return found.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) || a.number.localeCompare(b.number),
  )
}

/** Every change to the client's setup, or to the agency's Global recipients for null, newest first. */
async function history(
  db: Db,
  clientId: string | null,
): Promise<SetupChange[]> {
  const rows = await everyRow((from, to) =>
    db
      .from('setup_changes')
      .select('id, at, by_email, field, number, about, before, after')
      // A client's, or with no client the agency's Global ones.
      .filter('client_id', clientId === null ? 'is' : 'eq', clientId)
      .order('at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  )
  return rows.map((row) => {
    const before = setupValue(row.before)
    const after = setupValue(row.after)
    if (!isSetupField(row.field) || (before === null && after === null))
      throw new Error(`setup change ${String(row.id)} is not one the app reads`)
    return {
      id: row.id,
      at: new Date(row.at).toISOString(),
      byEmail: row.by_email,
      field: row.field,
      number: row.number,
      about: row.about,
      before,
      after,
    }
  })
}
