// A client's setup: its business details, and what staff type by hand about
// each of its tracking numbers. Which parts changed, as its history lists them.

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
export type SetupHistoryField = SetupField | 'added'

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
