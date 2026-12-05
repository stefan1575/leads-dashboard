import { expect, test } from 'vitest'
import { addCall, setBreaks } from '../../src/fakes/call-tracker/control.ts'
import { checkConnection } from '../../src/server/intake/health.ts'
import { newAgency } from '../support/agencies.ts'

test('recovering API access does not clear an unresolved recording download failure', async ({
  onTestFinished,
}) => {
  const now = new Date('2026-11-30T12:00:00Z')
  const at = (minute: number) => new Date(now.getTime() + minute * 60_000)
  const { admin, connectionId, account } = await newAgency(onTestFinished, {
    now,
  })
  await checkConnection(admin, connectionId, now)
  const [number] = await account.numbers()
  if (!number) throw new Error('No tracking number')
  await addCall(account.fake, account.apiKey, {
    trackingNumber: number.number,
    customerNumber: '+15125550142',
    customerName: 'Casey Testwood',
    direction: 'inbound',
    status: 'answered',
    startedAt: at(1).toISOString(),
    durationSeconds: 60,
  })

  const status = async () => {
    const { data, error } = await admin
      .from('health')
      .select('status')
      .eq('connection_id', connectionId)
      .eq('part', 'recordings')
      .single()
    if (error) throw new Error(error.message)
    return data.status
  }
  await setBreaks(account.fake, account.apiKey, { recordingGone: true })
  await checkConnection(admin, connectionId, at(5))
  expect(await status()).toBe('failing')
  await setBreaks(account.fake, account.apiKey, {
    refuseKey: true,
    recordingGone: true,
  })
  await checkConnection(admin, connectionId, at(10))
  expect(await status()).toBe('not_reached')
  await setBreaks(account.fake, account.apiKey, {
    refuseKey: false,
    recordingGone: true,
  })
  await checkConnection(admin, connectionId, at(15))
  expect(await status()).toBe('failing')
})
