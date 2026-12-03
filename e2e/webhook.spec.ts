import { expect, test } from '@playwright/test'

import { fakePort } from './where'

const fake = `http://localhost:${String(fakePort)}`

test('the webhook takes signed deliveries with nobody signed in', async ({
  request,
}) => {
  const call = await request.post(`${fake}/control/calls`)
  expect(call.status()).toBe(201)
  const { id } = (await call.json()) as { id: string }

  await expect(async () => {
    const control = await request.get(`${fake}/control`)
    const { webhooksSent } = (await control.json()) as {
      webhooksSent: Array<{ callId: string; status: number | null }>
    }
    expect(webhooksSent).toContainEqual({ callId: id, status: 200 })
  }).toPass({ timeout: 10_000 })
})
