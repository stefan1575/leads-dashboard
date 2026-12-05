// What the fake call tracker's API serves and takes. Every value it makes up is fictional.

export type Direction = 'inbound' | 'outbound'

export interface Company {
  id: string
  name: string
}

/** A tracking number the call tracker owns for a company. Its Source is the name shown for it. */
export interface TrackingNumber {
  id: string
  companyId: string
  number: string
  source: string
  /** Whether the number still rings through; an inactive one is kept, and lists as inactive. */
  active: boolean
}

export interface Call {
  id: string
  companyId: string
  trackingNumber: string
  customerNumber: string
  /** The caller's name as the call tracker knows it, if it does. */
  customerName: string | null
  direction: Direction
  status: 'answered' | 'missed'
  startedAt: string
  durationSeconds: number
  /** Where the recording is served, for an answered call; null for one that was missed. */
  recordingUrl: string | null
}

export interface Text {
  id: string
  companyId: string
  trackingNumber: string
  customerNumber: string
  customerName: string | null
  direction: Direction
  body: string
  sentAt: string
}

/** The parts of one account that a switch can break, one at a time. */
export interface Breaks {
  /** Webhooks are signed with a secret that isn't the account's. */
  wrongSecret: boolean
  /** The API answers 401 to the account's key. */
  refuseKey: boolean
  /** The API answers 429 to every request. */
  rateLimit: boolean
  /** Recordings answer 410 Gone. */
  recordingGone: boolean
  /** Finished calls send no webhook. */
  noWebhooks: boolean
}

export const noBreaks: Breaks = {
  wrongSecret: false,
  refuseKey: false,
  rateLimit: false,
  recordingGone: false,
  noWebhooks: false,
}

/** The body of the webhook sent for each finished call. */
export interface CallWebhook {
  event: 'call.completed'
  call: Call
}

/** The header that carries a webhook's signature: hex HMAC-SHA256 of the raw body with the account's secret. */
export const signatureHeader = 'x-fake-signature'

export interface NewAccount {
  seed: string
  /** The moment the made-up history ends; it reaches back 28 days from here. */
  now: string
  webhookUrl?: string | null
  apiKey?: string
  webhookSecret?: string
}

export interface AccountKeys {
  apiKey: string
  webhookSecret: string
}

export interface NewCall {
  trackingNumber: string
  customerNumber: string
  customerName?: string | null
  direction: Direction
  status: 'answered' | 'missed'
  startedAt: string
  durationSeconds?: number
}

/** A tracking number to add to a company, as a call tracker's user buys one. */
export interface NewNumber {
  companyId: string
  number: string
  source: string
  active?: boolean
}

export interface NewText {
  trackingNumber: string
  customerNumber: string
  customerName?: string | null
  direction: Direction
  body: string
  sentAt: string
}

/** What happened to the webhook of a call that was added. */
export type WebhookResult =
  | { sent: false; reason: 'no webhook address' | 'webhooks switched off' }
  | { sent: true; status: number }
  | { sent: true; error: string }

export interface AddedCall {
  call: Call
  webhook: WebhookResult
}
