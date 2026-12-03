// Calls made up by a test and delivered to the app the way the call tracker's
// webhook does, signed with the secret both sides use by default.

import { createHmac } from 'node:crypto'
import { expect } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'

export interface MadeUpCall {
  id: string
  companyId: string
  contactName: string
  finishedAt: Date
}

/** Delivers a missed inbound call through the webhook, and expects it taken. */
export async function deliverCall(
  request: APIRequestContext,
  { id, companyId, contactName, finishedAt }: MadeUpCall,
): Promise<void> {
  const when = finishedAt.toISOString()
  const data = JSON.stringify({
    type: 'call.finished',
    call: {
      id,
      companyId,
      trackingNumberId: `test-number-${companyId}`,
      trackingNumber: '+15125550100',
      source: 'Test source',
      contactNumber: '+15125550142',
      contactName,
      direction: 'inbound',
      status: 'missed',
      startedAt: when,
      finishedAt: when,
      durationSeconds: 0,
      hasRecording: false,
    },
  })
  const signature = createHmac('sha256', 'fake-webhook-secret')
    .update(data)
    .digest('hex')
  const res = await request.post('/api/webhooks/call-tracker', {
    data,
    headers: {
      'content-type': 'application/json',
      'x-call-tracker-signature': `sha256=${signature}`,
    },
  })
  expect(res.status()).toBe(200)
}
