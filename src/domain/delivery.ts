// What a delivery is, as the Deliveries page lists it.
import type { Channel } from './message.ts'

export type DeliveryKind =
  'call.completed' | 'calls' | 'texts' | 'companies' | 'numbers' | 'recording'

export interface DeliverySummary {
  id: number
  receivedAt: string
  channel: Channel
  kind: DeliveryKind
  about: string | null
  request: string
  status: number | null
  accepted: boolean
  refusedBecause: string | null
  itemCount: number | null
}

const nouns: Record<Exclude<DeliveryKind, 'recording'>, [string, string]> = {
  'call.completed': ['finished call', 'finished calls'],
  calls: ['call', 'calls'],
  texts: ['text', 'texts'],
  companies: ['company', 'companies'],
  numbers: ['number', 'numbers'],
}

/** What a delivery holds, in a few words: "12 calls", "Recording of ca_3". */
export function contents(delivery: DeliverySummary): string {
  if (delivery.kind === 'recording')
    return `Recording of ${delivery.about ?? 'a call'}`
  const [one, many] = nouns[delivery.kind]
  if (delivery.itemCount === null)
    return delivery.kind === 'call.completed'
      ? 'A finished call'
      : many.charAt(0).toUpperCase() + many.slice(1)
  return `${String(delivery.itemCount)} ${delivery.itemCount === 1 ? one : many}`
}
