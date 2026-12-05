// A client's setup: its business details, its numbers with where each is shown and which number it rings,
// and the history of every change. Every change goes through `changeSetup`, which calls the database's one
// writer of these tables, change_client_setup; it records who, when, and the value before and after. No
// role may write the tables any other way. Every function here acts as the signed-in staff member.
import { clientName } from '../domain/client.ts'
import { isSetupField, listOf, oneLine, setupValue } from '../domain/setup.ts'
import type {
  ClientDetails,
  ClientSetup,
  NumberSetup,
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
  return stored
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
    .select('id, name, active, trade, service_area, sites, owner_name')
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
  return {
    clientId,
    details,
    numbers: await clientNumbers(db, clientId),
    history: await history(db, clientId),
  }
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

/** Every change to the client's setup, newest first. */
async function history(db: Db, clientId: string): Promise<SetupChange[]> {
  const rows = await everyRow((from, to) =>
    db
      .from('setup_changes')
      .select('id, at, by_email, field, number, before, after')
      .eq('client_id', clientId)
      .order('at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  )
  return rows.map((row) => {
    const after = setupValue(row.after)
    if (!isSetupField(row.field) || after === null)
      throw new Error(`setup change ${String(row.id)} is not one the app reads`)
    return {
      id: row.id,
      at: new Date(row.at).toISOString(),
      byEmail: row.by_email,
      field: row.field,
      number: row.number,
      before: setupValue(row.before),
      after,
    }
  })
}
