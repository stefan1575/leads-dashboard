import { expect, test } from 'vitest'
import { readConnection } from '../../src/server/intake/read.ts'
import { setBreaks } from '../../src/fakes/call-tracker/control.ts'
import { newAgency } from '../support/agencies.ts'

test('a recording that keeps returning Gone is retired even after a long recording history', async ({
  onTestFinished,
}) => {
  const now = new Date('2026-11-30T12:00:00Z')
  const agency = await newAgency(onTestFinished, { now })
  const call = (await agency.account.calls()).find(
    (entry) => entry.recordingUrl,
  )
  if (!call) throw new Error('No call with a recording')
  await setBreaks(agency.account.fake, agency.account.apiKey, {
    recordingGone: true,
  })

  const past = {
    agency_id: agency.id,
    connection_id: agency.connectionId,
    received_at: '2026-11-01T12:00:00Z',
    channel: 'api',
    kind: 'recording',
    request: '/v1/recordings',
    status: 200,
    body: '\\x00',
    accepted: true,
  } as const
  const archived = await agency.admin.from('deliveries').insert(
    Array.from({ length: 1000 }, (_, i) => ({
      ...past,
      about: 'archived-call-' + String(i),
    })),
  )
  if (archived.error) throw new Error(archived.error.message)

  const attempts = async () => {
    const { count, error } = await agency.admin
      .from('deliveries')
      .select('id', { count: 'exact', head: true })
      .eq('connection_id', agency.connectionId)
      .eq('kind', 'recording')
      .eq('about', call.id)
    if (error) throw new Error(error.message)
    return count
  }
  for (const days of [0, 2, 4]) {
    await readConnection(
      agency.admin,
      agency.connectionId,
      new Date(now.getTime() + days * 86400000),
    )
  }
  const before = await attempts()
  expect(before).toBeGreaterThan(0)
  await readConnection(
    agency.admin,
    agency.connectionId,
    new Date(now.getTime() + 6 * 86400000),
  )
  expect(await attempts()).toBe(before)
})
