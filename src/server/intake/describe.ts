// A short account of what a delivery holds, for the Deliveries page.

import {
  callSchema,
  callsPageSchema,
  companiesSchema,
  numbersSchema,
  textsPageSchema,
  webhookSchema,
} from '#/server/call-tracker'
import { bodyText } from './deliveries'
import type { Call, Text } from '#/server/call-tracker'
import type { Delivery } from './deliveries'

export interface DeliveryItem {
  kind: 'call' | 'text' | 'company' | 'number' | 'recording'
  id: string
  summary: string
}

const call = (c: Call): DeliveryItem => ({
  kind: 'call',
  id: c.id,
  summary: `${c.contactName} ${c.contactNumber} · ${c.direction} ${c.status} · ${c.source}`,
})

const text = (t: Text): DeliveryItem => ({
  kind: 'text',
  id: t.id,
  summary: `${t.contactNumber} · ${t.direction} · ${t.source}: “${t.body}”`,
})

const recordingRequest = /^GET \/v1\/recordings\/([^/?]+)$/

export function describeDelivery(delivery: Delivery): Array<DeliveryItem> {
  const recording = recordingRequest.exec(delivery.request)
  if (recording?.[1] !== undefined) {
    if (!delivery.accepted) return []
    const kilobytes = (delivery.body.byteLength / 1024).toFixed(1)
    return [
      {
        kind: 'recording',
        id: decodeURIComponent(recording[1]),
        summary: `${decodeURIComponent(recording[1])} · ${delivery.contentType ?? 'no type'}, ${kilobytes} KB`,
      },
    ]
  }
  let body: unknown
  try {
    body = JSON.parse(bodyText(delivery))
  } catch {
    return []
  }
  const webhook = webhookSchema.safeParse(body)
  if (webhook.success) return [call(webhook.data.call)]
  const one = callSchema.safeParse(body)
  if (one.success && delivery.request.startsWith('GET /v1/calls/'))
    return [call(one.data)]
  const calls = callsPageSchema.safeParse(body)
  if (calls.success && delivery.request.startsWith('GET /v1/calls'))
    return calls.data.data.map(call)
  const texts = textsPageSchema.safeParse(body)
  if (texts.success && delivery.request.startsWith('GET /v1/texts'))
    return texts.data.data.map(text)
  const companies = companiesSchema.safeParse(body)
  if (companies.success && delivery.request.startsWith('GET /v1/companies'))
    return companies.data.data.map((c) => ({
      kind: 'company',
      id: c.id,
      summary: c.name,
    }))
  const numbers = numbersSchema.safeParse(body)
  if (numbers.success && delivery.request.startsWith('GET /v1/numbers'))
    return numbers.data.data.map((n) => ({
      kind: 'number',
      id: n.id,
      summary: `${n.number} · ${n.source}`,
    }))
  return []
}
