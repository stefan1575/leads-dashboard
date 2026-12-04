// A client's setup as its page shows it, and the edits staff make there. The
// numbers are the call tracker's: read from its newest list, for the
// companies linked to the client, and never typed in. All writing is done by
// `writeSetup`.

import { and, count, desc, eq, inArray } from 'drizzle-orm'

import {
  fieldLabel,
  lines,
  oneLine,
  ringsTo,
  sameValue,
  shownInMoreThanOnePlace,
  valueText,
} from '#/domain/setup'
import { numbersSchema } from '#/server/call-tracker'
import { checkName, companyNames, writeNamed } from '#/server/clients/clients'
import { schema } from '#/server/db/database'
import { newestAnswer } from '#/server/intake/deliveries'
import { writeSetup } from '#/server/setup/write'
import type {
  BusinessDetails,
  NumberSettings,
  SetupField,
  SetupHistoryField,
  SetupValue,
} from '#/domain/setup'
import type { Change } from '#/server/clients/clients'
import type { Database } from '#/server/db/database'
import type { Written } from '#/server/setup/write'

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

/**
 * One business detail as an editor changed it: what it was when they started,
 * as stored, and what they typed (sites one per line).
 */
export type DetailEdit =
  | {
      field: 'name' | 'trade' | 'serviceArea' | 'ownerName'
      from: string
      to: string
    }
  | { field: 'active'; from: boolean; to: boolean }
  | { field: 'sites'; from: Array<string>; to: string }

/**
 * A save's result. When the part was changed by someone else after the
 * editor started, nothing is saved, and `now` is what it is.
 */
export type SetupSave<TNow> =
  Change | { done: false; problem: string; now: TNow }

const quoted = (value: SetupValue): string =>
  valueText(value) === '' ? 'empty' : `“${valueText(value)}”`

/** Why a save was refused because someone else changed a part first. */
function staleProblem(
  stale: ReadonlyArray<SetupField>,
  now: Partial<Record<SetupField, SetupValue>>,
): string {
  const parts = stale.map(
    (field) => `${fieldLabel[field]} to ${quoted(now[field] ?? '')}`,
  )
  return `Not saved: since you started editing, someone else changed ${parts.join(' and ')}. Your edit is still here: save again to replace it.`
}

/**
 * Saves one business detail. Its value is written only if it is still what
 * the editor started from, so nobody's save undoes another's unseen.
 */
export async function saveDetails(
  db: Database,
  {
    clientId,
    edit,
    by,
  }: { clientId: number; edit: DetailEdit; by: number | null },
): Promise<SetupSave<SetupValue>> {
  const details: Partial<BusinessDetails> = {}
  const expected: Partial<BusinessDetails> = {}
  switch (edit.field) {
    case 'active':
      details.active = edit.to
      expected.active = edit.from
      break
    case 'sites':
      details.sites = lines(edit.to)
      expected.sites = edit.from
      break
    case 'name': {
      const checked = await checkName(db, edit.to, clientId)
      if ('problem' in checked) return { done: false, problem: checked.problem }
      details.name = checked.name
      expected.name = edit.from
      break
    }
    default:
      details[edit.field] = oneLine(edit.to)
      expected[edit.field] = edit.from
  }
  const write = () =>
    writeSetup(db, {
      by,
      write: { kind: 'details', clientId, details, expected },
    })
  const saved =
    details.name === undefined
      ? { written: await write() }
      : await writeNamed(details.name, write)
  if ('problem' in saved) return { done: false, problem: saved.problem }
  return answer(saved.written, (now) => now[edit.field])
}

/** What a write means to the editor who asked for it. */
function answer<TNow>(
  written: Written,
  now: (parts: Partial<Record<SetupField, SetupValue>>) => TNow | undefined,
): SetupSave<TNow> {
  if (written === null)
    return { done: false, problem: 'There is no such client' }
  if (!('stale' in written)) return { done: true }
  const value = now(written.now)
  if (value === undefined) throw new Error('a stale part has a value now')
  return {
    done: false,
    problem: staleProblem(written.stale, written.now),
    now: value,
  }
}

/** What is typed about a number: the places it is shown, one per line, and the number it rings. */
export interface TypedNumber {
  shownWhere: string
  ringsTo: string
}

/**
 * Saves where one of a client's numbers is shown and which number it rings.
 * Only the parts the editor changed from what they started with are
 * written, and each only if it is still what they started from.
 */
export async function saveNumber(
  db: Database,
  {
    clientId,
    numberId,
    from,
    typed,
    by,
  }: {
    clientId: number
    numberId: string
    /** What the editor started from, as stored. */
    from: NumberSettings
    typed: TypedNumber
    by: number | null
  },
): Promise<SetupSave<NumberSettings>> {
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
  const wanted: NumberSettings = {
    shownWhere: lines(typed.shownWhere),
    ringsTo: rings,
  }
  const settings: Partial<NumberSettings> = {}
  if (!sameValue(wanted.shownWhere, from.shownWhere))
    settings.shownWhere = wanted.shownWhere
  if (!sameValue(wanted.ringsTo, from.ringsTo))
    settings.ringsTo = wanted.ringsTo
  const written = await writeSetup(db, {
    by,
    write: {
      kind: 'number',
      clientId,
      numberId,
      number: number.number,
      settings,
      expected: from,
    },
  })
  return answer(written, (now) =>
    Array.isArray(now.shownWhere) && typeof now.ringsTo === 'string'
      ? { shownWhere: now.shownWhere, ringsTo: now.ringsTo }
      : undefined,
  )
}
