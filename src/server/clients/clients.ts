// The agency's clients, and which call tracker company is whose. A Message's
// client is its company's client: Unassigned is the Messages whose company is
// linked to no client, a query and not a copy. Linking and unlinking change
// only `company_links`, never a Message, so nothing is lost either way.

import { and, asc, count, desc, eq, gte, isNull, ne, sql } from 'drizzle-orm'

import { clientName } from '#/domain/client'
import { companiesSchema } from '#/server/call-tracker'
import { schema } from '#/server/db/database'
import { newestAnswer } from '#/server/intake/deliveries'
import { recordingStates } from '#/server/recordings/recordings'
import { writeSetup } from '#/server/setup/write'
import type { RecordingState } from '#/domain/recording'
import type { SwitcherClient } from '#/domain/client'
import type { Database } from '#/server/db/database'

export type Change = { done: true } | { done: false; problem: string }

const nameProblem = 'Give the client a name'
const takenProblem = (name: string): string =>
  `There is already a client called ${name}`

/** Whether another client already has this name, whatever the case. */
async function nameTaken(
  db: Database,
  name: string,
  except: number | null,
): Promise<boolean> {
  const [taken] = await db
    .select({ id: schema.clients.id })
    .from(schema.clients)
    .where(
      and(
        eq(sql`lower(${schema.clients.name})`, name.toLowerCase()),
        except === null ? undefined : ne(schema.clients.id, except),
      ),
    )
  return taken !== undefined
}

/** Whether an error is Postgres refusing a second row with the same unique value. */
function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ('code' in e && e.code === '23505') return true
  }
  return false
}

/** A typed name in one form, or why it can't be a client's: empty, or another client's already. */
export async function checkName(
  db: Database,
  typed: string,
  except: number | null,
): Promise<{ name: string } | { problem: string }> {
  const name = clientName(typed)
  if (name === null) return { problem: nameProblem }
  if (await nameTaken(db, name, except)) return { problem: takenProblem(name) }
  return { name }
}

/** Writes a change to a client's setup, or says why not when the name is taken meanwhile. */
export async function writeNamed<TWritten>(
  name: string,
  write: () => Promise<TWritten>,
): Promise<{ written: TWritten } | { problem: string }> {
  try {
    return { written: await write() }
  } catch (error) {
    if (isUniqueViolation(error)) return { problem: takenProblem(name) }
    throw error
  }
}

const noSuchClient = 'There is no such client'

/** Adds a client, active. */
export async function addClient(
  db: Database,
  { name: typed, addedBy }: { name: string; addedBy: number | null },
): Promise<{ done: true; id: number } | { done: false; problem: string }> {
  const checked = await checkName(db, typed, null)
  if ('problem' in checked) return { done: false, problem: checked.problem }
  const saved = await writeNamed(checked.name, () =>
    writeSetup(db, { by: addedBy, write: { kind: 'add', name: checked.name } }),
  )
  if ('problem' in saved) return { done: false, problem: saved.problem }
  return saved.written === null || saved.written.clientId === null
    ? { done: false, problem: noSuchClient }
    : { done: true, id: saved.written.clientId }
}

export async function renameClient(
  db: Database,
  { id, name: typed, by }: { id: number; name: string; by: number | null },
): Promise<Change> {
  const checked = await checkName(db, typed, id)
  if ('problem' in checked) return { done: false, problem: checked.problem }
  const renamed = await writeNamed(checked.name, () =>
    writeSetup(db, {
      by,
      write: { kind: 'details', clientId: id, details: { name: checked.name } },
    }),
  )
  if ('problem' in renamed) return { done: false, problem: renamed.problem }
  return renamed.written === null
    ? { done: false, problem: noSuchClient }
    : { done: true }
}

/** Marks a client active or inactive. Its companies stay linked, so its calls and texts stay its own. */
export async function setClientActive(
  db: Database,
  { id, active, by }: { id: number; active: boolean; by: number | null },
): Promise<void> {
  await writeSetup(db, {
    by,
    write: { kind: 'details', clientId: id, details: { active } },
  })
}

export interface ClientSummary extends SwitcherClient {
  /** The names of its linked companies. */
  companyNames: Array<string>
  calls: number
  texts: number
}

/** Each client, by name, with its linked companies and how many calls and texts are its own. */
export async function listClients(db: Database): Promise<Array<ClientSummary>> {
  const clients = await db
    .select()
    .from(schema.clients)
    .orderBy(asc(schema.clients.name))
  const links = await db.select().from(schema.companyLinks)
  const names = await companyNames(db)
  const tallies = await db
    .select({
      clientId: schema.companyLinks.clientId,
      kind: schema.messages.kind,
      n: count(),
    })
    .from(schema.messages)
    .innerJoin(
      schema.companyLinks,
      eq(schema.companyLinks.companyId, schema.messages.companyId),
    )
    .groupBy(schema.companyLinks.clientId, schema.messages.kind)
  const tally = (clientId: number, kind: 'call' | 'text'): number =>
    tallies.find((t) => t.clientId === clientId && t.kind === kind)?.n ?? 0
  return clients.map((client) => {
    const linked = links.filter((link) => link.clientId === client.id)
    return {
      id: client.id,
      name: client.name,
      active: client.active,
      companies: linked.length,
      companyNames: linked
        .map((link) => names.get(link.companyId) ?? link.companyId)
        .slice()
        .sort((a, b) => a.localeCompare(b)),
      calls: tally(client.id, 'call'),
      texts: tally(client.id, 'text'),
    }
  })
}

/** One client, or null when there is no such client. */
export async function findClient(
  db: Database,
  id: number,
): Promise<ClientSummary | null> {
  return (await listClients(db)).find((client) => client.id === id) ?? null
}

/** The companies' names, from the newest list of companies the call tracker answered with. */
export async function companyNames(db: Database): Promise<Map<string, string>> {
  const listed = await newestAnswer(db, 'GET /v1/companies', companiesSchema)
  return new Map(listed?.data.map((company) => [company.id, company.name]))
}

export interface CompanyRow {
  /** The call tracker's own id. */
  id: string
  /** The call tracker's name for it; its id when the call tracker hasn't listed it. */
  name: string
  client: { id: number; name: string } | null
  calls: number
  texts: number
}

/**
 * Every call tracker company the app knows of: those the call tracker lists,
 * and any a call or text came in from, by name.
 */
export async function listCompanies(db: Database): Promise<Array<CompanyRow>> {
  const names = await companyNames(db)
  const tallies = await db
    .select({
      companyId: schema.messages.companyId,
      kind: schema.messages.kind,
      n: count(),
    })
    .from(schema.messages)
    .groupBy(schema.messages.companyId, schema.messages.kind)
  const links = await db
    .select({
      companyId: schema.companyLinks.companyId,
      clientId: schema.clients.id,
      clientName: schema.clients.name,
    })
    .from(schema.companyLinks)
    .innerJoin(
      schema.clients,
      eq(schema.clients.id, schema.companyLinks.clientId),
    )
  const ids = new Set([
    ...names.keys(),
    ...tallies.map((t) => t.companyId),
    ...links.map((link) => link.companyId),
  ])
  const tally = (companyId: string, kind: 'call' | 'text'): number =>
    tallies.find((t) => t.companyId === companyId && t.kind === kind)?.n ?? 0
  return [...ids]
    .map((id) => {
      const link = links.find((l) => l.companyId === id)
      return {
        id,
        name: names.get(id) ?? id,
        client:
          link === undefined
            ? null
            : { id: link.clientId, name: link.clientName },
        calls: tally(id, 'call'),
        texts: tally(id, 'text'),
      }
    })
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Links a company to a client, in place of any client it was linked to. */
export async function linkCompany(
  db: Database,
  {
    companyId,
    clientId,
    linkedBy,
  }: { companyId: string; clientId: number; linkedBy: number | null },
): Promise<void> {
  const linkedAt = new Date()
  await db
    .insert(schema.companyLinks)
    .values({ companyId, clientId, linkedBy, linkedAt })
    .onConflictDoUpdate({
      target: schema.companyLinks.companyId,
      set: { clientId, linkedBy, linkedAt },
    })
}

/** Unlinks a company: its calls and texts are in Unassigned again. */
export async function unlinkCompany(
  db: Database,
  companyId: string,
): Promise<void> {
  await db
    .delete(schema.companyLinks)
    .where(eq(schema.companyLinks.companyId, companyId))
}

/** The clients for the switcher. */
export async function switcherClients(
  db: Database,
): Promise<Array<SwitcherClient>> {
  return db
    .select({
      id: schema.clients.id,
      name: schema.clients.name,
      active: schema.clients.active,
      companies: count(schema.companyLinks.companyId),
    })
    .from(schema.clients)
    .leftJoin(
      schema.companyLinks,
      eq(schema.companyLinks.clientId, schema.clients.id),
    )
    .groupBy(schema.clients.id)
}

export interface MessageRow {
  id: string
  kind: 'call' | 'text'
  occurredAt: Date
  direction: 'inbound' | 'outbound'
  contactNumber: string
  contactName: string | null
  source: string
  trackingNumber: string
  status: 'answered' | 'missed' | null
  durationSeconds: number | null
  body: string | null
  /** A call's recording; `none` for a text. */
  recording: RecordingState
  companyId: string
  companyName: string
}

/** Whose Messages: one client's, or those whose company is linked to no client. */
export type Owner = { clientId: number } | 'unassigned'

/** Which of an owner's Messages, newest first: `limit` of them after skipping `offset`, none before `since`. */
export interface Window {
  limit: number
  offset?: number
  since?: Date
}

/** One page of an owner's Messages, newest first, and how many it has in all. */
export async function messagesOf(
  db: Database,
  owner: Owner,
  { limit, offset = 0, since }: Window,
): Promise<{ total: number; messages: Array<MessageRow> }> {
  const whose = and(
    owner === 'unassigned'
      ? isNull(schema.companyLinks.companyId)
      : eq(schema.companyLinks.clientId, owner.clientId),
    since === undefined ? undefined : gte(schema.messages.occurredAt, since),
  )
  const [total] = await db
    .select({ n: count() })
    .from(schema.messages)
    .leftJoin(
      schema.companyLinks,
      eq(schema.companyLinks.companyId, schema.messages.companyId),
    )
    .where(whose)
  const rows = await db
    .select({ message: schema.messages })
    .from(schema.messages)
    .leftJoin(
      schema.companyLinks,
      eq(schema.companyLinks.companyId, schema.messages.companyId),
    )
    .where(whose)
    .orderBy(desc(schema.messages.occurredAt), asc(schema.messages.id))
    .limit(limit)
    .offset(offset)
  return {
    total: total?.n ?? 0,
    messages: await messageRows(
      db,
      rows.map(({ message }) => message),
    ),
  }
}

/** Messages as the screens list them: each with its company's name and its recording's state. */
export async function messageRows(
  db: Database,
  messages: ReadonlyArray<typeof schema.messages.$inferSelect>,
): Promise<Array<MessageRow>> {
  const names = await companyNames(db)
  const recordings = await recordingStates(db, messages)
  return messages.map((message) => ({
    id: message.id,
    kind: message.kind,
    occurredAt: message.occurredAt,
    direction: message.direction,
    contactNumber: message.contactNumber,
    contactName: message.contactName,
    source: message.source,
    trackingNumber: message.trackingNumber,
    status: message.status,
    durationSeconds: message.durationSeconds,
    body: message.body,
    recording: recordings.get(message.id) ?? 'none',
    companyId: message.companyId,
    companyName: names.get(message.companyId) ?? message.companyId,
  }))
}
