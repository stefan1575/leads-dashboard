// A client's setup: its business details, what staff type by hand about
// each of its tracking numbers, who gets its messages, its domains and its
// jobs system. Which parts changed, as its history lists them.

import { personNumber } from './lead'

/** A value in a client's setup, as its history keeps it. */
export type SetupValue = string | boolean | Array<string>

export interface BusinessDetails {
  name: string
  active: boolean
  /** What the business does, e.g. Plumbing. */
  trade: string
  /** Where it works. */
  serviceArea: string
  /** Its websites. */
  sites: Array<string>
  ownerName: string
}

/** What staff type about one tracking number. */
export interface NumberSettings {
  /** Each place the number is shown. */
  shownWhere: Array<string>
  /** The number it rings; empty when not given. */
  ringsTo: string
}

export type DetailField = keyof BusinessDetails
export type NumberField = keyof NumberSettings
export type SetupField = DetailField | NumberField

export const detailFields: ReadonlyArray<DetailField> = [
  'name',
  'active',
  'trade',
  'serviceArea',
  'sites',
  'ownerName',
]
export const numberFields: ReadonlyArray<NumberField> = [
  'shownWhere',
  'ringsTo',
]

export const fieldLabel: Record<SetupHistoryField, string> = {
  added: 'Client added',
  recipientAdded: 'Recipient added',
  recipientRemoved: 'Recipient removed',
  recipientName: "Recipient's name",
  recipientChannel: 'How they get messages',
  recipientAddress: "Recipient's address",
  recipientKinds: 'Which messages',
  recipientOn: 'Recipient on',
  globalOn: 'From Global, on for this client',
  domainAdded: 'Domain added',
  domainRemoved: 'Domain removed',
  domainName: 'Domain',
  domainRole: "Domain's role",
  domainOwner: 'Who owns the domain',
  domainDns: 'Who controls its DNS',
  domainMail: 'Where its mail is hosted',
  jobsSystem: 'Jobs system',
  jobsAccess: 'How its jobs can be read',
  jobsKey: "Jobs system's key",
  name: 'Name',
  active: 'Active',
  trade: 'Trade',
  serviceArea: 'Service area',
  sites: 'Sites',
  ownerName: "Owner's name",
  shownWhere: 'Where shown',
  ringsTo: 'Rings to',
}

/** What a line of a client's history is about: a part of its setup, or the client being added. */
export type SetupHistoryField =
  | SetupField
  | 'added'
  | 'recipientAdded'
  | 'recipientRemoved'
  | (typeof recipientHistory)[RecipientField]
  | 'globalOn'
  | 'domainAdded'
  | 'domainRemoved'
  | (typeof domainHistory)[DomainField]
  | (typeof jobsHistory)[JobsField]
  | 'jobsKey'

/** Text in one form: trimmed, with single spaces. */
export const oneLine = (typed: string): string =>
  typed.replace(/\s+/g, ' ').trim()

/** A list typed one item per line: each in one form, none empty, none twice whatever the case. */
export function lines(typed: string): Array<string> {
  const seen = new Set<string>()
  const items: Array<string> = []
  for (const line of typed.split(/\r?\n/)) {
    const item = oneLine(line)
    const key = item.toLowerCase()
    if (item === '' || seen.has(key)) continue
    seen.add(key)
    items.push(item)
  }
  return items
}

/** The number a tracking number rings, in E.164; null when it can't be read as a phone number. Empty stays empty. */
export function ringsTo(typed: string): string | null {
  const trimmed = typed.trim()
  if (trimmed === '') return ''
  const number = personNumber(trimmed)
  return number.startsWith('+') ? number : null
}

/** What is typed about a number: the places it is shown, one per line, and the number it rings. */
export interface TypedNumber {
  shownWhere: string
  ringsTo: string
}

/**
 * The parts of a number an editor changed from what they started with,
 * read the way they are saved, so a part only reformatted is left alone.
 * Null when what they typed for Rings to isn't a phone number.
 */
export function changedNumberParts(
  from: NumberSettings,
  typed: TypedNumber,
): Partial<NumberSettings> | null {
  const rings = ringsTo(typed.ringsTo)
  if (rings === null) return null
  const parts: Partial<NumberSettings> = {}
  const shownWhere = lines(typed.shownWhere)
  if (!sameValue(shownWhere, from.shownWhere)) parts.shownWhere = shownWhere
  if (!sameValue(rings, from.ringsTo)) parts.ringsTo = rings
  return parts
}

/** Whether a number is shown in more than one place, so a call to it can't say where the person saw it. */
export const shownInMoreThanOnePlace = (settings: NumberSettings): boolean =>
  settings.shownWhere.length > 1

/** Whether two values of a setup are the same. */
export const sameValue = (a: SetupValue, b: SetupValue): boolean =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((item, i) => item === b[i])
    : a === b

/** The parts that differ between two versions, in the order the page shows them, each with its value before and after. */
export function changedFields<TField extends string>(
  fields: ReadonlyArray<TField>,
  before: Readonly<Record<TField, SetupValue>>,
  after: Readonly<Record<TField, SetupValue>>,
): Array<{ field: TField; before: SetupValue; after: SetupValue }> {
  return fields
    .filter((field) => !sameValue(before[field], after[field]))
    .map((field) => ({ field, before: before[field], after: after[field] }))
}

/** A value as the History shows it. */
export function valueText(value: SetupValue | null): string {
  if (value === null) return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.join(', ')
  return value
}

/** Each kind of message a recipient can be sent, in the order the page lists them. */
export const messageKinds = ['Missed calls', 'Answered calls', 'Texts'] as const
export type MessageKind = (typeof messageKinds)[number]

/** How a recipient gets messages. */
export const channels = ['Email', 'Text'] as const
export type Channel = (typeof channels)[number]

/**
 * Someone who should get a client's messages, or, on the Global page, every
 * client's. A record only: the app sends nothing to anyone.
 */
export interface Recipient {
  name: string
  channel: Channel
  /** An email address in lower case, or a phone number in E.164. */
  address: string
  /** At least one, in the order of `messageKinds`. */
  kinds: Array<MessageKind>
  on: boolean
}
export type RecipientField = keyof Recipient
export const recipientFields: ReadonlyArray<RecipientField> = [
  'name',
  'channel',
  'address',
  'kinds',
  'on',
]
/** A recipient's part as its history names it. */
export const recipientHistory = {
  name: 'recipientName',
  channel: 'recipientChannel',
  address: 'recipientAddress',
  kinds: 'recipientKinds',
  on: 'recipientOn',
} as const satisfies Record<RecipientField, string>

/** What is typed about a recipient: all but whether they are on. */
export interface TypedRecipient {
  name: string
  channel: Channel
  address: string
  kinds: Array<MessageKind>
}

const emailAddress = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** A typed recipient in the form it is kept, or why it can't be one. */
export function readRecipient(
  typed: TypedRecipient,
): { recipient: Omit<Recipient, 'on'> } | { problem: string } {
  const name = oneLine(typed.name)
  if (name === '') return { problem: 'Give the recipient a name' }
  let address: string
  if (typed.channel === 'Email') {
    address = typed.address.trim().toLowerCase()
    if (!emailAddress.test(address))
      return { problem: 'Address: that is not an email address' }
  } else {
    address = personNumber(typed.address.trim())
    if (!address.startsWith('+'))
      return { problem: 'Number: that is not a phone number' }
  }
  const kinds = messageKinds.filter((kind) => typed.kinds.includes(kind))
  if (kinds.length === 0)
    return { problem: 'Pick at least one kind of message for them to get' }
  return { recipient: { name, channel: typed.channel, address, kinds } }
}

/** A recipient as one line of text, e.g. in History. */
export const recipientText = (recipient: Omit<Recipient, 'on'>): string =>
  `${recipient.name}: ${recipient.channel.toLowerCase()} to ${recipient.address}, for ${recipient.kinds.join(', ').toLowerCase()}`

/** Each role a domain can have. */
export const domainRoles = [
  'Main site',
  'Landing page',
  'Redirect',
  'Email only',
  'Parked',
] as const
export type DomainRole = (typeof domainRoles)[number]

/** One of a client's domains. */
export interface Domain {
  /** In lower case, e.g. example-plumbing.test. */
  name: string
  role: DomainRole
  /** Who owns it, e.g. The client. */
  owner: string
  /** Who controls its DNS. */
  dns: string
  /** Where its mail is hosted. */
  mail: string
}
export type DomainField = keyof Domain
export const domainFields: ReadonlyArray<DomainField> = [
  'name',
  'role',
  'owner',
  'dns',
  'mail',
]
export const domainHistory = {
  name: 'domainName',
  role: 'domainRole',
  owner: 'domainOwner',
  dns: 'domainDns',
  mail: 'domainMail',
} as const satisfies Record<DomainField, string>

const domainName =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/

/** A typed domain in the form it is kept, or why it can't be one. A web address is read as its domain. */
export function readDomain(
  typed: Domain,
): { domain: Domain } | { problem: string } {
  const name = typed.name
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '')
  if (!domainName.test(name))
    return { problem: 'Domain: that is not a domain, e.g. example.test' }
  return {
    domain: {
      name,
      role: typed.role,
      owner: oneLine(typed.owner),
      dns: oneLine(typed.dns),
      mail: oneLine(typed.mail),
    },
  }
}

/** Each way a jobs system's jobs can be read. */
export const jobsAccesses = [
  'With an API key',
  'From an exported file',
  'Not at all',
] as const
export type JobsAccess = (typeof jobsAccesses)[number]

/** Which jobs system a client uses and how its jobs can be read; empty when not given. */
export interface JobsSystem {
  system: string
  access: JobsAccess | ''
}
export type JobsField = keyof JobsSystem
export const jobsFields: ReadonlyArray<JobsField> = ['system', 'access']
export const jobsHistory = {
  system: 'jobsSystem',
  access: 'jobsAccess',
} as const satisfies Record<JobsField, string>

/**
 * A jobs system's key as its History shows it: whether there was one, never
 * the key itself.
 */
export const keyText = {
  none: '',
  kept: 'A key (not shown)',
  replaced: 'A new key (not shown)',
} as const

/**
 * The parts of an item an editor changed from what they started with, read
 * the way they are saved, so a part only reformatted is left alone.
 */
export function changedParts<
  TItem extends Record<TField, SetupValue>,
  TField extends keyof TItem & string,
>(
  fields: ReadonlyArray<TField>,
  from: Readonly<TItem>,
  read: Readonly<Partial<TItem>>,
): Partial<TItem> {
  const parts: Partial<TItem> = {}
  for (const field of fields) {
    const value = read[field]
    if (value !== undefined && !sameValue(value, from[field]))
      parts[field] = value
  }
  return parts
}
