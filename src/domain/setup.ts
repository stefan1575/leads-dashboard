// A client's setup: its business details, where each of its tracking numbers is shown and which number
// it rings, who gets its messages, its domains, its jobs system, and the history of every change to them.
// It is a record for staff: nothing in the app sends anyone a message.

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

/** How a recipient would get messages. */
export type ReachBy = 'email' | 'text'

/** A kind of message a recipient gets. */
export type MessageKind = 'call' | 'missed_call' | 'text'

export const messageKinds: readonly MessageKind[] = [
  'call',
  'missed_call',
  'text',
]

/** Who should get a client's messages, or every client's for a Global recipient. */
export interface Recipient {
  id: string
  name: string
  reachBy: ReachBy
  /** An email address, or a phone number in E.164. */
  address: string
  kinds: MessageKind[]
  enabled: boolean
}

/** A Global recipient as a client's Setup shows it: on or off for that client. */
export interface GlobalRecipient extends Recipient {
  /** Whether it gets this client's messages; switched off for this client alone. */
  onForClient: boolean
}

/** What a domain is for. */
export type DomainRole =
  'website' | 'landing_page' | 'redirect' | 'email' | 'parked'

export const domainRoles: readonly DomainRole[] = [
  'website',
  'landing_page',
  'redirect',
  'email',
  'parked',
]

export interface Domain {
  id: string
  /** Lower case, such as example.com. */
  name: string
  role: DomainRole
  /** Who owns it. */
  owner: string
  /** Who controls its DNS. */
  dns: string
  /** Where its mail is hosted. */
  mail: string
}

/** How a client's jobs can be read: not said yet, through its API with a key, by export, or not at all. */
export type JobsAccess = '' | 'api' | 'export' | 'none'

export const jobsAccesses: readonly JobsAccess[] = ['', 'api', 'export', 'none']

/** The client's jobs system. Its key is never read back: only whether one is set. */
export interface JobsSystem {
  system: string
  access: JobsAccess
  hasKey: boolean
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
  | 'recipient'
  | 'recipient_name'
  | 'recipient_channel'
  | 'recipient_address'
  | 'recipient_kinds'
  | 'recipient_enabled'
  | 'global_recipient_enabled'
  | 'domain'
  | 'domain_name'
  | 'domain_role'
  | 'domain_owner'
  | 'domain_dns'
  | 'domain_mail'
  | 'jobs_system'
  | 'jobs_access'
  | 'jobs_key'

/** A domain's settings as History keeps them when it is added or removed. */
export type DomainSettings = Omit<Domain, 'id'>

/** A value a setup field holds: text, a list of text, whether something is on, or a whole domain. */
export type SetupValue = string | string[] | boolean | DomainSettings

/** One change in a client's history. */
export interface SetupChange {
  id: number
  at: string
  byEmail: string
  field: SetupField
  /** The tracking number a change is about; null for anything else. */
  number: string | null
  /** The recipient or domain a change to one of its fields is about, as it was named then. */
  about: string | null
  /** Null when the client, a recipient or a domain was added. */
  before: SetupValue | null
  /** Null when a recipient or a domain was removed. */
  after: SetupValue | null
}

export interface ClientSetup {
  clientId: string
  details: ClientDetails
  numbers: NumberSetup[]
  recipients: Recipient[]
  /** The agency's Global recipients, each on or off for this client. */
  globalRecipients: GlobalRecipient[]
  domains: Domain[]
  jobs: JobsSystem
  /** Newest first. */
  history: SetupChange[]
}

/** The agency's Global recipients and the history of their changes. */
export interface GlobalSetup {
  recipients: Recipient[]
  /** Newest first. */
  history: SetupChange[]
}

/** What staff fill in about a recipient. */
export type RecipientFields = Omit<Recipient, 'id'>

/** Adding a recipient, removing one, or changing some of its fields. */
export type RecipientChange =
  | { add: RecipientFields }
  | { remove: string }
  | { id: string; change: Partial<RecipientFields> }

/** What staff fill in about a domain. */
export type DomainFields = Omit<Domain, 'id'>

/** Adding a domain, removing one, or changing some of its fields. */
export type DomainChange =
  | { add: DomainFields }
  | { remove: string }
  | { id: string; change: Partial<DomainFields> }

/** A change to make to a client's setup: any of its parts. */
export interface SetupChanges {
  details?: Partial<ClientDetails>
  numbers?: {
    connectionId: string
    number: string
    shownWhere?: string[]
    ringsTo?: string
  }[]
  recipients?: RecipientChange[]
  /** Whether each Global recipient named gets this client's messages. */
  globalRecipients?: { recipientId: string; onForClient: boolean }[]
  domains?: DomainChange[]
  jobs?: {
    system?: string
    access?: JobsAccess
    /** A new key, which replaces any the client had. */
    key?: string
  }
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
  recipient: 'Recipient',
  recipient_name: 'Name',
  recipient_channel: 'By',
  recipient_address: 'Address',
  recipient_kinds: 'Gets',
  recipient_enabled: 'On',
  global_recipient_enabled: 'On for this client',
  domain: 'Domain',
  domain_name: 'Name',
  domain_role: 'Role',
  domain_owner: 'Owner',
  domain_dns: 'DNS',
  domain_mail: 'Mail',
  jobs_system: 'Jobs system',
  jobs_access: 'Jobs read by',
  jobs_key: 'Jobs key',
}

/** The thing a field of a recipient or domain belongs to, as History names it. */
function group(field: SetupField): string | null {
  if (field === 'global_recipient_enabled') return 'Global recipient'
  if (field.startsWith('recipient_')) return 'Recipient'
  if (field.startsWith('domain_')) return 'Domain'
  return null
}

/** What a change is about, as History names it: a detail, a number's field, or a recipient's or domain's. */
export function changeLabel(
  change: Pick<SetupChange, 'field' | 'number' | 'about'>,
): string {
  const label = labels[change.field]
  if (change.number !== null) return `${change.number}: ${label}`
  const of = group(change.field)
  return of === null || change.about === null
    ? label
    : `${of} ${change.about}: ${label}`
}

const reachByLabels: Record<ReachBy, string> = { email: 'Email', text: 'Text' }

export const kindLabels: Record<MessageKind, string> = {
  call: 'Answered calls',
  missed_call: 'Missed calls',
  text: 'Texts',
}

export const roleLabels: Record<DomainRole, string> = {
  website: 'Website',
  landing_page: 'Landing page',
  redirect: 'Redirect',
  email: 'Email only',
  parked: 'Parked',
}

export const accessLabels: Record<JobsAccess, string> = {
  '': 'Not known yet',
  api: 'Its API, with a key',
  export: 'An export',
  none: 'Can’t be read',
}

/** How a recipient is reached, as the page and History say it. */
export function reachByLabel(reachBy: ReachBy): string {
  return reachByLabels[reachBy]
}

function labelOf<T extends string>(
  table: Record<T, string>,
  value: string,
): string {
  return value in table ? table[value as T] : value
}

/** A value as History shows it. */
export function shownValue(
  field: SetupField,
  value: SetupValue | null,
): string {
  if (value === null) return '—'
  if (field === 'active') return value === true ? 'Active' : 'Inactive'
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (isDomainSettings(value)) return domainShown(value)
  if (field === 'recipient_kinds' && Array.isArray(value))
    return value.map((kind) => labelOf(kindLabels, kind)).join(', ')
  if (Array.isArray(value)) return value.length === 0 ? '—' : value.join(', ')
  if (field === 'recipient_channel') return labelOf(reachByLabels, value)
  if (field === 'domain_role') return labelOf(roleLabels, value)
  if (field === 'jobs_access') return labelOf(accessLabels, value)
  if (field === 'jobs_key')
    return value === 'replaced' ? 'Replaced (hidden)' : 'Set (hidden)'
  return value === '' ? '—' : value
}

/** An email address as it is kept, in lower case, or null when it isn't one. */
export function emailAddress(typed: string): string | null {
  const kept = typed.trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(kept) && kept.length <= 320
    ? kept
    : null
}

/**
 * A phone number in E.164, as Leads hold numbers: ten digits are a North American number. Null when it
 * has too few or too many digits to be one.
 */
export function phoneNumber(typed: string): string | null {
  const digits = typed.replace(/[^0-9]/g, '')
  const e164 =
    !typed.trim().startsWith('+') && digits.length === 10
      ? `+1${digits}`
      : `+${digits}`
  return /^\+[0-9]{8,15}$/.test(e164) ? e164 : null
}

/** The address a recipient is reached at, in the one form it is kept in, or null when it isn't one. */
export function recipientAddress(
  reachBy: ReachBy,
  typed: string,
): string | null {
  return reachBy === 'email' ? emailAddress(typed) : phoneNumber(typed)
}

/** A domain as it is kept: lower case, with no scheme, path or trailing dot. Null when it isn't one. */
export function domainName(typed: string): string | null {
  const kept = typed
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '')
  const label = '[a-z0-9]([a-z0-9-]*[a-z0-9])?'
  return new RegExp(`^${label}(\\.${label})+$`).test(kept) && kept.length <= 253
    ? kept
    : null
}

const fields: readonly string[] = Object.keys(labels)

/** Whether `value` is a kind of message a recipient can get. */
export function isMessageKind(value: string): value is MessageKind {
  return (messageKinds as readonly string[]).includes(value)
}

/** Whether `value` is what a domain can be for. */
export function isDomainRole(value: string): value is DomainRole {
  return (domainRoles as readonly string[]).includes(value)
}

/** Whether `value` is a way a client's jobs can be read. */
export function isJobsAccess(value: string): value is JobsAccess {
  return (jobsAccesses as readonly string[]).includes(value)
}

/** Whether `field` is one a setup change can be about. */
export function isSetupField(field: string): field is SetupField {
  return fields.includes(field)
}

/** A domain as History shows it: its name, what it is for, and each setting it has. */
function domainShown(domain: DomainSettings): string {
  const settings = [
    labelOf(roleLabels, domain.role),
    domain.owner === '' ? null : `owned by ${domain.owner}`,
    domain.dns === '' ? null : `DNS by ${domain.dns}`,
    domain.mail === '' ? null : `mail at ${domain.mail}`,
  ].filter((each) => each !== null)
  return `${domain.name} (${settings.join('; ')})`
}

function isDomainSettings(
  value: string | string[] | DomainSettings,
): value is DomainSettings {
  return typeof value === 'object' && !Array.isArray(value)
}

function domainSettings(value: object): DomainSettings | null {
  const text = (key: string): string | null => {
    const each: unknown = Reflect.get(value, key)
    return typeof each === 'string' ? each : null
  }
  const name = text('name')
  const role = domainRoles.find((each) => each === text('role'))
  const owner = text('owner')
  const dns = text('dns')
  const mail = text('mail')
  return name === null ||
    role === undefined ||
    owner === null ||
    dns === null ||
    mail === null
    ? null
    : { name, role, owner, dns, mail }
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
  if (typeof value === 'object' && value !== null) return domainSettings(value)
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

/**
 * Only what the staff member changed about a recipient from what was saved when the page opened. A
 * changed address or way to reach them sends both, so the address is checked against the way.
 */
export function changedRecipient(
  saved: RecipientFields,
  typed: RecipientFields,
): Partial<RecipientFields> {
  const changed: Partial<RecipientFields> = {}
  if (oneLine(typed.name) !== saved.name) changed.name = typed.name
  if (
    typed.reachBy !== saved.reachBy ||
    recipientAddress(typed.reachBy, typed.address) !== saved.address
  ) {
    changed.reachBy = typed.reachBy
    changed.address = typed.address
  }
  const kinds = messageKinds.filter((kind) => typed.kinds.includes(kind))
  if (!sameList(kinds, saved.kinds)) changed.kinds = kinds
  if (typed.enabled !== saved.enabled) changed.enabled = typed.enabled
  return changed
}

/** Only what the staff member changed about a domain from what was saved when the page opened. */
export function changedDomain(
  saved: DomainFields,
  typed: DomainFields,
): Partial<DomainFields> {
  const changed: Partial<DomainFields> = {}
  if (domainName(typed.name) !== saved.name) changed.name = typed.name
  if (typed.role !== saved.role) changed.role = typed.role
  if (oneLine(typed.owner) !== saved.owner) changed.owner = typed.owner
  if (oneLine(typed.dns) !== saved.dns) changed.dns = typed.dns
  if (oneLine(typed.mail) !== saved.mail) changed.mail = typed.mail
  return changed
}
