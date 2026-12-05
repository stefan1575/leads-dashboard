import { expect, test } from 'vitest'
import { addCall, setBreaks } from '../../src/fakes/call-tracker/control.ts'
import { checkConnection } from '../../src/server/intake/health.ts'
import { newAgency, newAppWebhook } from '../support/agencies.ts'

test('Health detects a missing first live webhook after a healthy check', async ({
  onTestFinished,
}) => {
  const now = new Date('2026-11-30T12:00:00Z')
  const at = (minute: number) => new Date(now.getTime() + minute * 60_000)
  const app = await newAppWebhook(onTestFinished, now)
  const { admin, connectionId, account } = await newAgency(onTestFinished, {
    app,
    now,
  })
  await checkConnection(admin, connectionId, now)
  const [number] = await account.numbers()
  if (!number) throw new Error('No tracking number')
  await setBreaks(account.fake, account.apiKey, { noWebhooks: true })
  await addCall(account.fake, account.apiKey, {
    trackingNumber: number.number,
    customerNumber: '+15125550142',
    customerName: 'Casey Testwood',
    direction: 'inbound',
    status: 'answered',
    startedAt: at(1).toISOString(),
    durationSeconds: 60,
  })

  await checkConnection(admin, connectionId, at(10))
  const { data, error } = await admin
    .from('health')
    .select('status')
    .eq('connection_id', connectionId)
    .eq('part', 'webhook')
    .single()
  if (error) throw new Error(error.message)
  expect(data.status).toBe('failing')
})
