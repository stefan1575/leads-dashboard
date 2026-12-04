// What the call tracker's API and webhook send, as the app reads it.

import { z } from 'zod'

const direction = z.enum(['inbound', 'outbound'])

export const callSchema = z.object({
  id: z.string(),
  companyId: z.string(),
  trackingNumberId: z.string(),
  trackingNumber: z.string(),
  source: z.string(),
  contactNumber: z.string(),
  contactName: z.string(),
  direction,
  status: z.enum(['answered', 'missed']),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  durationSeconds: z.number().int().nonnegative(),
  hasRecording: z.boolean(),
})
export type Call = z.infer<typeof callSchema>

export const textSchema = z.object({
  id: z.string(),
  companyId: z.string(),
  trackingNumberId: z.string(),
  trackingNumber: z.string(),
  source: z.string(),
  contactNumber: z.string(),
  direction,
  body: z.string(),
  sentAt: z.iso.datetime(),
})
export type Text = z.infer<typeof textSchema>

export const companySchema = z.object({ id: z.string(), name: z.string() })
export const trackingNumberSchema = z.object({
  id: z.string(),
  companyId: z.string(),
  number: z.string(),
  source: z.string(),
  /**
   * Whether the number still takes calls. A list kept before the call
   * tracker said so listed only numbers that did.
   */
  active: z.boolean().default(true),
})
export type TrackingNumber = z.infer<typeof trackingNumberSchema>

const page = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), page: z.number(), hasMore: z.boolean() })

export const callsPageSchema = page(callSchema)
export const textsPageSchema = page(textSchema)
export const companiesSchema = z.object({ data: z.array(companySchema) })
export const numbersSchema = z.object({ data: z.array(trackingNumberSchema) })

export const webhookSchema = z.object({
  type: z.literal('call.finished'),
  call: callSchema,
})

export const signatureHeader = 'x-call-tracker-signature'
