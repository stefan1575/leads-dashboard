// Reads what the call tracker sends into the domain's terms, or says why it can't.
import type {
  Direction,
  TrackedCall,
  TrackedText,
} from '../../domain/message.ts'

export type Parsed<T> = { ok: true; value: T } | { ok: false; reason: string }

class Unexpected extends Error {}

type Fields = Record<string, unknown>

function object(value: unknown, what: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Unexpected(`${what} is not an object`)
  return value as Fields
}

function list(body: Fields, name: string): unknown[] {
  const value = body[name]
  if (!Array.isArray(value)) throw new Unexpected(`${name} is not a list`)
  return value
}

function text(item: Fields, name: string): string {
  const value = item[name]
  if (typeof value !== 'string' || value === '')
    throw new Unexpected(`${name} is not text`)
  return value
}

function optionalText(item: Fields, name: string): string | null {
  return item[name] === null ? null : text(item, name)
}

function time(item: Fields, name: string): string {
  const value = text(item, name)
  if (Number.isNaN(Date.parse(value)))
    throw new Unexpected(`${name} is not a time`)
  return value
}

function direction(item: Fields): Direction {
  const value = item['direction']
  if (value !== 'inbound' && value !== 'outbound')
    throw new Unexpected('direction is not inbound or outbound')
  return value
}

function call(value: unknown): TrackedCall {
  const item = object(value, 'a call')
  const status = item['status']
  if (status !== 'answered' && status !== 'missed')
    throw new Unexpected('status is not answered or missed')
  const duration = item['durationSeconds']
  if (typeof duration !== 'number' || !Number.isInteger(duration))
    throw new Unexpected('durationSeconds is not a whole number')
  return {
    id: text(item, 'id'),
    companyId: text(item, 'companyId'),
    trackingNumber: text(item, 'trackingNumber'),
    customerNumber: text(item, 'customerNumber'),
    customerName: optionalText(item, 'customerName'),
    direction: direction(item),
    status,
    startedAt: time(item, 'startedAt'),
    durationSeconds: duration,
    recordingUrl: optionalText(item, 'recordingUrl'),
  }
}

function sentText(value: unknown): TrackedText {
  const item = object(value, 'a text')
  return {
    id: text(item, 'id'),
    companyId: text(item, 'companyId'),
    trackingNumber: text(item, 'trackingNumber'),
    customerNumber: text(item, 'customerNumber'),
    customerName: optionalText(item, 'customerName'),
    direction: direction(item),
    body: text(item, 'body'),
    sentAt: time(item, 'sentAt'),
  }
}

function parse<T>(body: Uint8Array, read: (json: Fields) => T): Parsed<T> {
  let json: unknown
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
  } catch {
    return { ok: false, reason: 'not JSON' }
  }
  try {
    return { ok: true, value: read(object(json, 'the body')) }
  } catch (error) {
    if (error instanceof Unexpected) return { ok: false, reason: error.message }
    throw error
  }
}

/** The finished call a `call.completed` webhook carries. */
export function webhookCall(body: Uint8Array): Parsed<TrackedCall> {
  return parse(body, (json) => {
    if (json['event'] !== 'call.completed')
      throw new Unexpected('event is not call.completed')
    return call(json['call'])
  })
}

export function calls(body: Uint8Array): Parsed<TrackedCall[]> {
  return parse(body, (json) => list(json, 'calls').map(call))
}

export function texts(body: Uint8Array): Parsed<TrackedText[]> {
  return parse(body, (json) => list(json, 'texts').map(sentText))
}

/** A company as the call tracker lists it. */
export interface TrackedCompany {
  id: string
  name: string
}

export function companies(body: Uint8Array): Parsed<TrackedCompany[]> {
  return parse(body, (json) =>
    list(json, 'companies').map((value) => {
      const item = object(value, 'one of companies')
      return { id: text(item, 'id'), name: text(item, 'name') }
    }),
  )
}

/** A tracking number as the call tracker lists it, with its Source. */
export interface TrackedNumber {
  id: string
  companyId: string
  number: string
  source: string
  /** Whether it still rings through. A listing from before the call tracker said so lists every number active. */
  active: boolean
}

function active(item: Fields): boolean {
  const value = item['active'] ?? true
  if (typeof value !== 'boolean')
    throw new Unexpected('active is not true or false')
  return value
}

export function numbers(body: Uint8Array): Parsed<TrackedNumber[]> {
  return parse(body, (json) =>
    list(json, 'numbers').map((value) => {
      const item = object(value, 'one of numbers')
      return {
        id: text(item, 'id'),
        companyId: text(item, 'companyId'),
        number: text(item, 'number'),
        source: text(item, 'source'),
        active: active(item),
      }
    }),
  )
}
