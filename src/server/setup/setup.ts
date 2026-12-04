// A client's setup as its page shows it, and the edits staff make there; and
// the Global recipients, who get every client's messages. The numbers are the
// call tracker's: read from its newest list, for the companies linked to the
// client, and never typed in. A jobs system's key never leaves the server:
// nothing here reads it. All writing is done by `writeSetup`.

import { and, asc, count, desc, eq, inArray, isNull } from 'drizzle-orm'

import {
  changedNumberParts,
  changedParts,
  channels,
  domainFields,
  domainRoles,
  fieldLabel,
  jobsAccesses,
  jobsFields,
  lines,
  messageKinds,
  oneLine,
  readDomain,
  readRecipient,
  recipientFields,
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
  Domain,
  JobsSystem,
  NumberSettings,
  Recipient,
  RecipientField,
  SetupHistoryField,
  SetupValue,
  TypedNumber,
  TypedRecipient,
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
  /** For a recipient's or a domain's part, which one. */
  item: string | null
  before: SetupValue | null
  after: SetupValue
}

export interface ClientSetup {
  id: number
  details: BusinessDetails
  /** Whether the call tracker has listed its numbers yet. */
  numbersListed: boolean
  numbers: Array<SetupNumber>
  /** Its own recipients, in the order added. */
  recipients: Array<SavedRecipient>
  /** The Global recipients, each with whether it is switched off for this client. */
  global: Array<GlobalRecipient>
  /** By name. */
  domains: Array<SavedDomain>
  jobs: JobsSetup
  /** Newest first. */
  history: Array<HistoryEntry>
}

export interface SavedRecipient extends Recipient {
  id: number
}

export interface GlobalRecipient extends SavedRecipient {
  /** Switched off for this client, while the others still get it. */
  offHere: boolean
}

export interface SavedDomain extends Domain {
  id: number
}

/** A client's jobs system, as pages get it: whether it has a key and since when, never the key. */
export interface JobsSetup extends JobsSystem {
  keySetAt: Date | null
}

/** The Global recipients and the History of their changes. */
export interface GlobalSetup {
  recipients: Array<SavedRecipient>
  history: Array<HistoryEntry>
}

const recipientColumns = {
  id: schema.recipients.id,
  name: schema.recipients.name,
  channel: schema.recipients.channel,
  address: schema.recipients.address,
  kinds: schema.recipients.kinds,
  on: schema.recipients.on,
}

/** The History of a client's setup, or of the Global recipients, newest first. */
async function historyOf(
  db: Database,
  clientId: number | null,
): Promise<Array<HistoryEntry>> {
  const rows = await db
    .select({ entry: schema.setupHistory, by: schema.staff.email })
    .from(schema.setupHistory)
    .leftJoin(schema.staff, eq(schema.staff.id, schema.setupHistory.by))
    .where(
      clientId === null
        ? isNull(schema.setupHistory.clientId)
        : eq(schema.setupHistory.clientId, clientId),
    )
    .orderBy(desc(schema.setupHistory.at), desc(schema.setupHistory.id))
  return rows.map(({ entry, by }) => ({
    id: entry.id,
    at: entry.at,
    by,
    field: entry.field,
    number: entry.number,
    item: entry.item,
    before: entry.before,
    after: entry.after,
  }))
}

/** The Global recipients, in the order added, and their History. */
export async function globalSetup(db: Database): Promise<GlobalSetup> {
  return {
    recipients: await db
      .select(recipientColumns)
      .from(schema.recipients)
      .where(isNull(schema.recipients.clientId))
      .orderBy(asc(schema.recipients.id)),
    history: await historyOf(db, null),
  }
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

  const recipients = await db
    .select(recipientColumns)
    .from(schema.recipients)
    .where(eq(schema.recipients.clientId, clientId))
    .orderBy(asc(schema.recipients.id))
  const { recipients: global } = await globalSetup(db)
  const off = await db
    .select({ id: schema.globalRecipientsOff.recipientId })
    .from(schema.globalRecipientsOff)
    .where(eq(schema.globalRecipientsOff.clientId, clientId))
  const domains = await db
    .select({
      id: schema.domains.id,
      name: schema.domains.name,
      role: schema.domains.role,
      owner: schema.domains.owner,
      dns: schema.domains.dns,
      mail: schema.domains.mail,
    })
    .from(schema.domains)
    .where(eq(schema.domains.clientId, clientId))
    .orderBy(asc(schema.domains.name))
  // Every column but the key, which never leaves the server.
  const [jobs] = await db
    .select({
      system: schema.jobsSystems.system,
      access: schema.jobsSystems.access,
      keySetAt: schema.jobsSystems.keySetAt,
    })
    .from(schema.jobsSystems)
    .where(eq(schema.jobsSystems.clientId, clientId))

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
    recipients,
    global: global.map((recipient) => ({
      ...recipient,
      offHere: off.some((o) => o.id === recipient.id),
    })),
    domains,
    jobs: jobs ?? { system: '', access: '', keySetAt: null },
    history: await historyOf(db, clientId),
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
  stale: ReadonlyArray<{ field: SetupHistoryField; now: SetupValue }>,
): string {
  const parts = stale.map(
    ({ field, now }) => `${fieldLabel[field]} to ${quoted(now)}`,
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
  now: (parts: Readonly<Record<string, SetupValue>>) => TNow | undefined,
  missing = 'There is no such client',
): SetupSave<TNow> {
  if (written === null) return { done: false, problem: missing }
  if ('refused' in written) return { done: false, problem: written.refused }
  if (!('stale' in written)) return { done: true }
  const value = now(written.now)
  if (value === undefined) throw new Error('a stale part has a value now')
  return {
    done: false,
    problem: staleProblem(written.stale),
    now: value,
  }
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
  const settings = changedNumberParts(from, typed)
  if (settings === null)
    return { done: false, problem: 'Rings to: that is not a phone number' }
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

/** A recipient as `writeSetup` says it is now, if it reads as one. */
function asRecipient(
  parts: Readonly<Record<string, SetupValue>>,
): Recipient | undefined {
  const { name, channel, address, kinds, on } = parts
  const channelNow = channels.find((c) => c === channel)
  const kindsNow = Array.isArray(kinds)
    ? messageKinds.filter((kind) => kinds.includes(kind))
    : undefined
  return typeof name === 'string' &&
    channelNow !== undefined &&
    typeof address === 'string' &&
    kindsNow !== undefined &&
    typeof on === 'boolean'
    ? { name, channel: channelNow, address, kinds: kindsNow, on }
    : undefined
}

/** A domain as `writeSetup` says it is now, if it reads as one. */
function asDomain(
  parts: Readonly<Record<string, SetupValue>>,
): Domain | undefined {
  const { name, role, owner, dns, mail } = parts
  const roleNow = domainRoles.find((r) => r === role)
  return typeof name === 'string' &&
    roleNow !== undefined &&
    typeof owner === 'string' &&
    typeof dns === 'string' &&
    typeof mail === 'string'
    ? { name, role: roleNow, owner, dns, mail }
    : undefined
}

function asJobs(
  parts: Readonly<Record<string, SetupValue>>,
): JobsSystem | undefined {
  const { system, access } = parts
  const accessNow = access === '' ? '' : jobsAccesses.find((a) => a === access)
  return typeof system === 'string' && accessNow !== undefined
    ? { system, access: accessNow }
    : undefined
}

const recipientGone =
  'That recipient isn’t on this list any more: someone else removed it'
const domainGone =
  'That domain isn’t this client’s any more: someone else removed it'

/** Adds a recipient, on: to a client's list, or, with no client, to the Global list. */
export async function addRecipient(
  db: Database,
  {
    clientId,
    typed,
    by,
  }: { clientId: number | null; typed: TypedRecipient; by: number | null },
): Promise<SetupSave<never>> {
  const read = readRecipient(typed)
  if ('problem' in read) return { done: false, problem: read.problem }
  const written = await writeSetup(db, {
    by,
    write: { kind: 'addRecipient', clientId, recipient: read.recipient },
  })
  return answer(written, () => undefined)
}

/**
 * Saves what an editor typed about a recipient. Only the parts they changed
 * from what they started with are written, each only if it is still that.
 */
export async function saveRecipient(
  db: Database,
  {
    clientId,
    recipientId,
    from,
    typed,
    by,
  }: {
    clientId: number | null
    recipientId: number
    from: Recipient
    typed: TypedRecipient
    by: number | null
  },
): Promise<SetupSave<Recipient>> {
  const read = readRecipient(typed)
  if ('problem' in read) return { done: false, problem: read.problem }
  const written = await writeSetup(db, {
    by,
    write: {
      kind: 'recipient',
      clientId,
      recipientId,
      recipient: changedParts<Recipient, RecipientField>(
        recipientFields,
        from,
        read.recipient,
      ),
      expected: from,
    },
  })
  return answer(written, asRecipient, recipientGone)
}

/** Switches a recipient on or off, unless someone else did first. */
export async function switchRecipient(
  db: Database,
  {
    clientId,
    recipientId,
    from,
    on,
    by,
  }: {
    clientId: number | null
    recipientId: number
    from: Recipient
    on: boolean
    by: number | null
  },
): Promise<SetupSave<Recipient>> {
  const written = await writeSetup(db, {
    by,
    write: {
      kind: 'recipient',
      clientId,
      recipientId,
      recipient: { on },
      expected: from,
    },
  })
  return answer(written, asRecipient, recipientGone)
}

/** Removes a recipient, if it is still what the editor saw. */
export async function removeRecipient(
  db: Database,
  {
    clientId,
    recipientId,
    from,
    by,
  }: {
    clientId: number | null
    recipientId: number
    from: Recipient
    by: number | null
  },
): Promise<SetupSave<Recipient>> {
  const written = await writeSetup(db, {
    by,
    write: { kind: 'removeRecipient', clientId, recipientId, expected: from },
  })
  return answer(written, asRecipient, recipientGone)
}

/** Switches a Global recipient on or off for one client, leaving every other client as it is. */
export async function setGlobalOn(
  db: Database,
  {
    clientId,
    recipientId,
    on,
    by,
  }: { clientId: number; recipientId: number; on: boolean; by: number | null },
): Promise<SetupSave<never>> {
  const written = await writeSetup(db, {
    by,
    write: { kind: 'globalOn', clientId, recipientId, on },
  })
  return answer(
    written,
    () => undefined,
    'There is no such client or Global recipient',
  )
}

export async function addDomain(
  db: Database,
  {
    clientId,
    typed,
    by,
  }: { clientId: number; typed: Domain; by: number | null },
): Promise<SetupSave<never>> {
  const read = readDomain(typed)
  if ('problem' in read) return { done: false, problem: read.problem }
  const written = await writeSetup(db, {
    by,
    write: { kind: 'addDomain', clientId, domain: read.domain },
  })
  return answer(written, () => undefined)
}

/** Saves the parts of a domain its editor changed, each only if it is still what they started from. */
export async function saveDomain(
  db: Database,
  {
    clientId,
    domainId,
    from,
    typed,
    by,
  }: {
    clientId: number
    domainId: number
    from: Domain
    typed: Domain
    by: number | null
  },
): Promise<SetupSave<Domain>> {
  const read = readDomain(typed)
  if ('problem' in read) return { done: false, problem: read.problem }
  const written = await writeSetup(db, {
    by,
    write: {
      kind: 'domain',
      clientId,
      domainId,
      domain: changedParts(domainFields, from, read.domain),
      expected: from,
    },
  })
  return answer(written, asDomain, domainGone)
}

export async function removeDomain(
  db: Database,
  {
    clientId,
    domainId,
    from,
    by,
  }: { clientId: number; domainId: number; from: Domain; by: number | null },
): Promise<SetupSave<Domain>> {
  const written = await writeSetup(db, {
    by,
    write: { kind: 'removeDomain', clientId, domainId, expected: from },
  })
  return answer(written, asDomain, domainGone)
}

/** Saves which jobs system a client uses and how its jobs can be read. */
export async function saveJobs(
  db: Database,
  {
    clientId,
    from,
    typed,
    by,
  }: {
    clientId: number
    from: JobsSystem
    typed: JobsSystem
    by: number | null
  },
): Promise<SetupSave<JobsSystem>> {
  const written = await writeSetup(db, {
    by,
    write: {
      kind: 'jobs',
      clientId,
      jobs: changedParts(jobsFields, from, {
        system: oneLine(typed.system),
        access: typed.access,
      }),
      expected: from,
    },
  })
  return answer(written, asJobs)
}

/** Sets or replaces a client's jobs system key. It is kept, and never sent back. */
export async function setJobsKey(
  db: Database,
  { clientId, key, by }: { clientId: number; key: string; by: number | null },
): Promise<SetupSave<never>> {
  const trimmed = key.trim()
  if (trimmed === '') return { done: false, problem: 'Type the key to keep' }
  const written = await writeSetup(db, {
    by,
    write: { kind: 'jobsKey', clientId, key: trimmed },
  })
  return answer(written, () => undefined)
}
