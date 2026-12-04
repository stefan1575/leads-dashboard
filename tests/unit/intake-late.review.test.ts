import { expect, test } from 'vitest'
import { addText } from '../../src/fakes/call-tracker/control.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency } from '../support/agencies.ts'

test('a later read imports a newly listed text with an older timestamp', async ({
  onTestFinished,
}) => {
  const now = new Date('2026-11-30T12:00:00Z')
  const agency = await newAgency(onTestFinished, { now, seed: 'late-text' })
  await readConnection(agency.admin, agency.connectionId, now)

  const [number] = await agency.account.numbers()
  if (!number) throw new Error('the account has no numbers')
  const before = await agency.account.texts()
  const newest = before.at(-1)
  if (!newest) throw new Error('the account has no seeded texts')
  const added = await addText(agency.account.fake, agency.account.apiKey, {
    trackingNumber: number.number,
    customerNumber: '+15125550142',
    direction: 'inbound',
    body: 'Please call me back.',
    sentAt: new Date(Date.parse(newest.sentAt) - 60_000).toISOString(),
  })
  expect(await agency.account.texts()).toContainEqual(added)

  await readConnection(
    agency.admin,
    agency.connectionId,
    new Date('2026-11-30T13:00:00Z'),
  )
  const { data, error } = await agency.admin
    .from('messages')
    .select('body')
    .eq('agency_id', agency.id)
    .eq('kind', 'text')
    .eq('tracker_id', added.id)
  expect(error).toBeNull()
  expect(data).toEqual([{ body: added.body }])
})
