import { expect, test } from 'vitest'
import { shownValue } from '../../src/domain/setup.ts'
import { addClient } from '../../src/server/clients.ts'
import { changeSetup, readSetup } from '../../src/server/setup.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const later = new Date('2026-12-01T12:00:00Z')

test('client History records the name when a client is added', async () => {
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, now, 'Larchmont Glass')
  expect((await readSetup(staff.db, client.id))?.history).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ field: 'name', after: 'Larchmont Glass' }),
    ]),
  )
})

test('History preserves a removed domain’s settings', async () => {
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, now, 'Fernhill Plumbing')
  const domain = {
    name: 'booking.fernhill.example',
    role: 'landing_page',
    owner: 'Fernhill Holdings',
    dns: 'Blue Pine DNS',
    mail: 'Grey Finch Mail',
  } as const
  await changeSetup(staff.db, client.id, { domains: [{ add: domain }] }, now)
  const saved = (await readSetup(staff.db, client.id))?.domains[0]
  expect(saved).toMatchObject(domain)
  if (!saved) throw new Error('the domain was not added')
  await changeSetup(
    staff.db,
    client.id,
    { domains: [{ remove: saved.id }] },
    later,
  )
  const setup = await readSetup(staff.db, client.id)
  expect(setup?.domains).toEqual([])
  const before = setup?.history
    .filter((change) => Date.parse(change.at) === later.getTime())
    .map((change) => shownValue(change.field, change.before))
    .join(' ')
  for (const value of [domain.name, domain.owner, domain.dns, domain.mail])
    expect(before).toContain(value)
})
