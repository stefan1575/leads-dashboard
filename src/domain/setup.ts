// A client's setup: its business details, where each of its tracking numbers is shown and which number
// it rings, and the history of every change to them.

/** What staff type about a client's business. */
export interface ClientDetails {
  name: string
  active: boolean
  trade: string
  serviceArea: string
  /** The client's websites, one per entry. */
  sites: string[]
  ownerName: string
}

/** A tracking number of one of the client's companies, as the call tracker lists it, with what staff typed about it. */
export interface NumberSetup {
  connectionId: string
  number: string
  source: string
  companyName: string | null
  /** Whether the call tracker says it still rings through. */
  active: boolean
  /** Each place the number is shown. */
  shownWhere: string[]
  ringsTo: string
}

/** The parts of a setup a change can be about. */
export type SetupField =
  | 'name'
  | 'active'
  | 'trade'
  | 'service_area'
  | 'sites'
  | 'owner_name'
  | 'shown_where'
  | 'rings_to'

/** A value a setup field holds: text, a list of text, or whether the client is active. */
export type SetupValue = string | string[] | boolean

/** One change in a client's history. */
export interface SetupChange {
  id: number
  at: string
  byEmail: string
  field: SetupField
  /** The tracking number a change is about; null for a business detail. */
  number: string | null
  /** Null when the client was added. */
  before: SetupValue | null
  after: SetupValue
}

export interface ClientSetup {
  clientId: string
  details: ClientDetails
  numbers: NumberSetup[]
  /** Newest first. */
  history: SetupChange[]
}

/** A change to make to a client's setup: any of its details, and what is typed about any of its numbers. */
export interface SetupChanges {
  details?: Partial<ClientDetails>
  numbers?: {
    connectionId: string
    number: string
    shownWhere?: string[]
    ringsTo?: string
  }[]
}

/** One line of text in the one form it is kept in: trimmed, with each run of spaces made one. */
export function oneLine(typed: string): string {
  return typed.trim().replace(/\s+/g, ' ')
}

/** A list typed one entry per line, each kept as one line, with blank and repeated entries dropped. */
export function listOf(typed: string): string[] {
  const entries = typed.split(/\r?\n/).map(oneLine).filter(Boolean)
  return [...new Set(entries)]
}

/** A number shown in more than one place can't tell which of them a call came from, so the page flags it. */
export function shownInManyPlaces(
  setup: Pick<NumberSetup, 'shownWhere'>,
): boolean {
  return setup.shownWhere.length > 1
}

const labels: Record<SetupField, string> = {
  name: 'Name',
  active: 'Status',
  trade: 'Trade',
  service_area: 'Service area',
  sites: 'Sites',
  owner_name: 'Owner',
  shown_where: 'Shown where',
  rings_to: 'Rings to',
}

/** What a change is about, as History names it: a detail, or a number's field. */
export function changeLabel(
  change: Pick<SetupChange, 'field' | 'number'>,
): string {
  const label = labels[change.field]
  return change.number === null ? label : `${change.number}: ${label}`
}

/** A value as History shows it. */
export function shownValue(
  field: SetupField,
  value: SetupValue | null,
): string {
  if (value === null) return '—'
  if (field === 'active') return value === true ? 'Active' : 'Inactive'
  if (Array.isArray(value)) return value.length === 0 ? '—' : value.join(', ')
  if (typeof value === 'boolean') return String(value)
  return value === '' ? '—' : value
}

const fields: readonly string[] = Object.keys(labels)

/** Whether `field` is one a setup change can be about. */
export function isSetupField(field: string): field is SetupField {
  return fields.includes(field)
}

/** A value read back from history, or null when it isn't one a setup holds. */
export function setupValue(value: unknown): SetupValue | null {
  if (typeof value === 'string' || typeof value === 'boolean') return value
  if (Array.isArray(value)) {
    const entries: unknown[] = value
    return entries.every((each) => typeof each === 'string')
      ? entries.filter((each) => typeof each === 'string')
      : null
  }
  return null
}

/** A client's details as typed in the form, before each is put in the one form it is kept in. */
export interface TypedDetails {
  name: string
  active: boolean
  trade: string
  serviceArea: string
  /** One site per line. */
  sites: string
  ownerName: string
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((each, at) => each === b[at])
}

/**
 * Only the details the staff member changed from what was saved when the form opened, so a save never
 * puts back a value another staff member changed meanwhile.
 */
export function changedDetails(
  saved: ClientDetails,
  typed: TypedDetails,
): Partial<ClientDetails> {
  const changed: Partial<ClientDetails> = {}
  if (oneLine(typed.name) !== saved.name) changed.name = typed.name
  if (typed.active !== saved.active) changed.active = typed.active
  if (oneLine(typed.trade) !== saved.trade) changed.trade = typed.trade
  if (oneLine(typed.serviceArea) !== saved.serviceArea)
    changed.serviceArea = typed.serviceArea
  if (oneLine(typed.ownerName) !== saved.ownerName)
    changed.ownerName = typed.ownerName
  const sites = listOf(typed.sites)
  if (!sameList(sites, saved.sites)) changed.sites = sites
  return changed
}

/** Only what the staff member changed about a number from what was saved when the page opened. */
export function changedNumber(
  saved: Pick<
    NumberSetup,
    'connectionId' | 'number' | 'shownWhere' | 'ringsTo'
  >,
  typed: { shownWhere: string; ringsTo: string },
): NonNullable<SetupChanges['numbers']>[number] {
  const shownWhere = listOf(typed.shownWhere)
  return {
    connectionId: saved.connectionId,
    number: saved.number,
    ...(sameList(shownWhere, saved.shownWhere) ? {} : { shownWhere }),
    ...(oneLine(typed.ringsTo) === saved.ringsTo
      ? {}
      : { ringsTo: typed.ringsTo }),
  }
}
