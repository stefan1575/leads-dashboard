// What a Message is: one call or one text, as the call tracker describes it.

export type Direction = 'inbound' | 'outbound'

/** How something reached the app: pushed by the call tracker's webhook, or read from its API. */
export type Channel = 'webhook' | 'api'

/** A call as the call tracker describes it. */
export interface TrackedCall {
  id: string
  companyId: string
  trackingNumber: string
  customerNumber: string
  customerName: string | null
  direction: Direction
  status: 'answered' | 'missed'
  startedAt: string
  durationSeconds: number
  recordingUrl: string | null
}

/** A text as the call tracker describes it. */
export interface TrackedText {
  id: string
  companyId: string
  trackingNumber: string
  customerNumber: string
  customerName: string | null
  direction: Direction
  body: string
  sentAt: string
}

interface Common {
  /** The call tracker's own id: one Message per id, however many times it arrives. */
  trackerId: string
  companyId: string
  trackingNumber: string
  customerNumber: string
  customerName: string | null
  direction: Direction
  at: string
}

export type Message =
  | (Common & {
      kind: 'call'
      status: 'answered' | 'missed'
      durationSeconds: number
      recordingUrl: string | null
    })
  | (Common & { kind: 'text'; body: string })

export function callMessage(call: TrackedCall): Message {
  return {
    kind: 'call',
    trackerId: call.id,
    companyId: call.companyId,
    trackingNumber: call.trackingNumber,
    customerNumber: call.customerNumber,
    customerName: call.customerName,
    direction: call.direction,
    at: call.startedAt,
    status: call.status,
    durationSeconds: call.durationSeconds,
    recordingUrl: call.recordingUrl,
  }
}

export function textMessage(text: TrackedText): Message {
  return {
    kind: 'text',
    trackerId: text.id,
    companyId: text.companyId,
    trackingNumber: text.trackingNumber,
    customerNumber: text.customerNumber,
    customerName: text.customerName,
    direction: text.direction,
    at: text.sentAt,
    body: text.body,
  }
}

/**
 * Whether a version of a Message that came by `incoming` replaces the one the app already holds.
 * The API's version is the one shown: it replaces any version held, and a webhook only fills a gap.
 */
export function replacesHeldVersion(incoming: Channel): boolean {
  return incoming === 'api'
}

/** A Message as a page lists it: with its own id and its company's name, if the call tracker gave one. */
export type ListedMessage = Message & { id: string; companyName: string | null }
