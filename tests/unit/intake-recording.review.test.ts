import { expect, test } from 'vitest'
import { setBreaks } from '../../src/fakes/call-tracker/control.ts'
import { fromBytea } from '../../src/server/db.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency } from '../support/agencies.ts'

test('a later read copies a recording that is available again', async ({
  onTestFinished,
}) => {
  const now = new Date('2026-11-30T12:00:00Z')
  const agency = await newAgency(onTestFinished, {
    now,
    seed: 'recording-recovery',
  })
  const call = (await agency.account.calls()).find((item) => item.recordingUrl)
  if (!call?.recordingUrl) throw new Error('no seeded recording')
  const path = new URL(call.recordingUrl).pathname
  await setBreaks(agency.account.fake, agency.account.apiKey, {
    recordingGone: true,
  })
  expect((await agency.account.get(path)).status).toBe(410)
  await readConnection(agency.admin, agency.connectionId, now)

  await setBreaks(agency.account.fake, agency.account.apiKey, {
    recordingGone: false,
  })
  const audio = await agency.account.get(path)
  expect(audio.status).toBe(200)
  const bytes = Buffer.from(await audio.arrayBuffer())
  await readConnection(
    agency.admin,
    agency.connectionId,
    new Date('2026-11-30T13:00:00Z'),
  )
  const { data, error } = await agency.admin
    .from('deliveries')
    .select('body')
    .eq('agency_id', agency.id)
    .eq('kind', 'recording')
    .eq('about', call.id)
    .eq('accepted', true)
  expect(error).toBeNull()
  expect(data).toHaveLength(1)
  const first = data?.[0]
  if (!first) throw new Error('no stored recording')
  expect(Buffer.from(fromBytea(first.body)).equals(bytes)).toBe(true)
})
