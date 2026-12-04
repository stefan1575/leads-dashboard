// A client's setup as its page shows it, and the edits staff make there. The
// numbers are the call tracker's: read from its newest list, for the
// companies linked to the client, and never typed in. All writing is done by
// `writeSetup`.

import { and, count, desc, eq, inArray } from 'drizzle-orm'

import {
  lines,
  oneLine,
  ringsTo,
  shownInMoreThanOnePlace,
} from '#/domain/setup'
import { numbersSchema } from '#/server/call-tracker'
import { checkName, companyNames, writeNamed } from '#/server/clients/clients'
import { schema } from '#/server/db/database'
import { newestAnswer } from '#/server/intake/deliveries'
import { writeSetup } from '#/server/setup/write'
import type {
  BusinessDetails,
  NumberSettings,
  SetupHistoryField,
  SetupValue,
} from '#/domain/setup'
import type { Change } from '#/server/clients/clients'
import type { Database } from '#/server/db/database'

export interface SetupNumber extends NumberSettings {
  /** The call tracker's id for it. */
  id: string
  number: string
  source: string
  /** Whether it still takes calls, as the call tracker says. */
  active: boolean
  companyId: string
  companyName: string
  /** How many calls have come in on it or gone out from it. */
  calls: number
  /** Shown in more than one place. */
  flagged: boolean
}

export interface HistoryEntry {
  id: number
  at: Date
  /** The email of who made it; null for a change made outside the app's pages. */
  by: string | null
  field: SetupHistoryField
  /** For a number's part, the number. */
  number: string | null
  before: SetupValue | null
  after: SetupValue
}

export interface ClientSetup {
  id: number
  details: BusinessDetails
  /** Whether the call tracker has listed its numbers yet. */
  numbersListed: boolean
  numbers: Array<SetupNumber>
  /** Newest first. */
  history: Array<HistoryEntry>
}

/** The tracking numbers of the companies linked to a client, from the call tracker's newest list; null when it hasn't listed any yet. */
async function listedNumbers(
  db: Database,
  clientId: number,
): Promise<Array<{
  id: string
  number: string
  source: string
  active: boolean
  companyId: string
}> | null> {
  const listed = await newestAnswer(db, 'GET /v1/numbers', numbersSchema)
  if (listed === null) return null
  const links = await db
    .select({ companyId: schema.companyLinks.companyId })
    .from(schema.companyLinks)
    .where(eq(schema.companyLinks.clientId, clientId))
  const companies = new Set(links.map((link) => link.companyId))
  return listed.data.filter((number) => companies.has(number.companyId))
}

/** A client's setup, or null when there is no such client. */
export async function clientSetup(
  db: Database,
  clientId: number,
): Promise<ClientSetup | null> {
  const [client] = await db
    .select()
    .from(schema.clients)
    .where(eq(schema.clients.id, clientId))
  if (client === undefined) return null

  const listed = await listedNumbers(db, clientId)
  const names = await companyNames(db)
  const settings = await db
    .select()
    .from(schema.numberSetup)
    .where(eq(schema.numberSetup.clientId, clientId))
  const companyIds = [...new Set((listed ?? []).map((n) => n.companyId))]
  const calls =
    companyIds.length === 0
      ? []
      : await db
          .select({
            companyId: schema.messages.companyId,
            number: schema.messages.trackingNumber,
            n: count(),
          })
          .from(schema.messages)
          .where(
            and(
              eq(schema.messages.kind, 'call'),
              inArray(schema.messages.companyId, companyIds),
            ),
          )
          .groupBy(schema.messages.companyId, schema.messages.trackingNumber)
  const numbers = (listed ?? [])
    .map((number): SetupNumber => {
      const typed = settings.find((s) => s.numberId === number.id) ?? {
        shownWhere: [],
        ringsTo: '',
      }
      return {
        ...number,
        companyName: names.get(number.companyId) ?? number.companyId,
        calls:
          calls.find(
            (c) =>
              c.companyId === number.companyId && c.number === number.number,
          )?.n ?? 0,
        shownWhere: typed.shownWhere,
        ringsTo: typed.ringsTo,
        flagged: shownInMoreThanOnePlace(typed),
      }
    })
    .sort(
      (a, b) =>
        a.companyName.localeCompare(b.companyName) ||
        Number(b.active) - Number(a.active) ||
        a.number.localeCompare(b.number),
    )

  const history = await db
    .select({ entry: schema.setupHistory, by: schema.staff.email })
    .from(schema.setupHistory)
    .leftJoin(schema.staff, eq(schema.staff.id, schema.setupHistory.by))
    .where(eq(schema.setupHistory.clientId, clientId))
    .orderBy(desc(schema.setupHistory.at), desc(schema.setupHistory.id))

  return {
    id: client.id,
    details: {
      name: client.name,
      active: client.active,
      trade: client.trade,
      serviceArea: client.serviceArea,
      sites: client.sites,
      ownerName: client.ownerName,
    },
    numbersListed: listed !== null,
    numbers,
    history: history.map(({ entry, by }) => ({
      id: entry.id,
      at: entry.at,
      by,
      field: entry.field,
      number: entry.number,
      before: entry.before,
      after: entry.after,
    })),
  }
}

/** Business details as typed on the page: sites one per line. */
export interface TypedDetails {
  name: string
  active: boolean
  trade: string
  serviceArea: string
  sites: string
  ownerName: string
}

/**
 * Saves the business details an editor changed; a detail left out stays as it
 * is, so a page loaded before someone else's save doesn't undo it. Only what
 * changed is written, and each change is in its history.
 */
export async function saveDetails(
  db: Database,
  {
    clientId,
    typed,
    by,
  }: { clientId: number; typed: Partial<TypedDetails>; by: number | null },
): Promise<Change> {
  const details: Partial<BusinessDetails> = {}
  if (typed.active !== undefined) details.active = typed.active
  if (typed.trade !== undefined) details.trade = oneLine(typed.trade)
  if (typed.serviceArea !== undefined)
    details.serviceArea = oneLine(typed.serviceArea)
  if (typed.sites !== undefined) details.sites = lines(typed.sites)
  if (typed.ownerName !== undefined)
    details.ownerName = oneLine(typed.ownerName)
  const write = () =>
    writeSetup(db, { by, write: { kind: 'details', clientId, details } })
  if (typed.name === undefined) {
    const written = await write()
    return written === null
      ? { done: false, problem: 'There is no such client' }
      : { done: true }
  }
  const checked = await checkName(db, typed.name, clientId)
  if ('problem' in checked) return { done: false, problem: checked.problem }
  details.name = checked.name
  const saved = await writeNamed(checked.name, write)
  return saved.done ? { done: true } : saved
}

/** What is typed about a number: the places it is shown, one per line, and the number it rings. */
export interface TypedNumber {
  shownWhere: string
  ringsTo: string
}

/** Saves where one of a client's numbers is shown and which number it rings. */
export async function saveNumber(
  db: Database,
  {
    clientId,
    numberId,
    typed,
    by,
  }: {
    clientId: number
    numberId: string
    typed: TypedNumber
    by: number | null
  },
): Promise<Change> {
  const listed = await listedNumbers(db, clientId)
  const number = listed?.find((n) => n.id === numberId)
  if (number === undefined)
    return {
      done: false,
      problem: "That number isn't one the call tracker lists for this client",
    }
  const rings = ringsTo(typed.ringsTo)
  if (rings === null)
    return { done: false, problem: 'Rings to: that is not a phone number' }
  const written = await writeSetup(db, {
    by,
    write: {
      kind: 'number',
      clientId,
      numberId,
      number: number.number,
      settings: { shownWhere: lines(typed.shownWhere), ringsTo: rings },
    },
  })
  return written === null
    ? { done: false, problem: 'There is no such client' }
    : { done: true }
}
