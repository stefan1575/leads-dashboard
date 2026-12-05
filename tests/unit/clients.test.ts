import { expect, test } from 'vitest'
import {
  ClientRefused,
  addClient,
  clientMessages,
  linkCompany,
  listClients,
  listCompanies,
  renameClient,
  setClientActive,
  unassignedMessages,
} from '../../src/server/clients.ts'
import { rebuildMessages } from '../../src/server/intake/deliveries.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import {
  newAgency,
  newAgencyWithoutFake,
  newStaff,
} from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')

test('staff add, rename and deactivate a client, two clients never share a name, and another agency’s staff can’t touch it', async () => {
  const agency = await newAgencyWithoutFake()
  const other = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const outsider = await newStaff(other.id)

  const added = await addClient(staff.db, agency.id, '  Harborview   Dental ')
  expect(added).toMatchObject({ name: 'Harborview Dental', active: true })
  await expect(
    addClient(staff.db, agency.id, 'harborview dental'),
  ).rejects.toThrow(ClientRefused)
  await expect(addClient(staff.db, agency.id, '   ')).rejects.toThrow(
    ClientRefused,
  )
  await addClient(staff.db, agency.id, 'Bluebell Roofing')

  await renameClient(staff.db, added.id, 'Harborview Family Dental')
  await setClientActive(staff.db, added.id, false)
  await expect(
    renameClient(staff.db, added.id, 'Bluebell Roofing'),
  ).rejects.toThrow(ClientRefused)

  expect(await listClients(staff.db)).toEqual([
    {
      id: expect.any(String) as string,
      name: 'Bluebell Roofing',
      active: true,
      companies: [],
    },
    {
      id: added.id,
      name: 'Harborview Family Dental',
      active: false,
      companies: [],
    },
  ])

  await expect(
    renameClient(outsider.db, added.id, 'Taken Over'),
  ).rejects.toThrow(ClientRefused)
  await expect(setClientActive(outsider.db, added.id, true)).rejects.toThrow(
    ClientRefused,
  )
  await expect(addClient(outsider.db, agency.id, 'Sneaky')).rejects.toThrow()
  expect(await listClients(outsider.db)).toEqual([])
})

test('a company with no client has its calls and texts in Unassigned; linked, they are the client’s; unlinked, they are back; none is ever lost', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await readConnection(agency.admin, agency.connectionId, now)
  const staff = await newStaff(agency.id)
  const listedCompanies = await agency.account.companies()
  const [first, second] = listedCompanies
  if (!first || !second) throw new Error('the account has too few companies')
  const all = [
    ...(await agency.account.calls()),
    ...(await agency.account.texts()),
  ]
  const idsOf = (companyId: string) =>
    all
      .filter((item) => item.companyId === companyId)
      .map((item) => item.id)
      .sort()
  const ids = (page: { messages: { trackerId: string }[] }) =>
    page.messages.map((message) => message.trackerId).sort()

  const companies = await listCompanies(staff.db)
  expect(companies.map((company) => [company.companyId, company.name])).toEqual(
    listedCompanies
      .map((company) => [company.id, company.name])
      .sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
  )
  expect(companies.every((company) => company.clientId === null)).toBe(true)
  const before = await unassignedMessages(staff.db, 1)
  expect(before.total).toBe(all.length)
  expect(ids(before)).toEqual(all.map((item) => item.id).sort())

  const client = await addClient(staff.db, agency.id, first.name)
  const company = { connectionId: agency.connectionId, companyId: first.id }
  await linkCompany(staff.db, agency.id, company, client.id)

  const theClients = await clientMessages(staff.db, client.id, 1)
  expect(ids(theClients)).toEqual(idsOf(first.id))
  expect(
    theClients.messages.every((message) => message.companyName === first.name),
  ).toBe(true)
  const unassigned = await unassignedMessages(staff.db, 1)
  expect(ids(unassigned)).not.toContain(idsOf(first.id)[0])
  expect(unassigned.total + theClients.total).toBe(all.length)
  expect(await listClients(staff.db)).toEqual([
    { ...client, companies: [first.name] },
  ])

  // A rebuild of everything derived from deliveries keeps the link.
  await rebuildMessages(agency.admin, agency.id)
  expect(ids(await clientMessages(staff.db, client.id, 1))).toEqual(
    idsOf(first.id),
  )

  // Linking a second company adds its calls and texts; unlinking the first gives its back to Unassigned.
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: second.id },
    client.id,
  )
  await linkCompany(staff.db, agency.id, company, null)
  expect(ids(await clientMessages(staff.db, client.id, 1))).toEqual(
    idsOf(second.id),
  )
  const after = await unassignedMessages(staff.db, 1)
  expect(ids(after)).toEqual(
    all
      .filter((item) => item.companyId !== second.id)
      .map((item) => item.id)
      .sort(),
  )

  // An inactive client takes no new company, and keeps the ones it has.
  await setClientActive(staff.db, client.id, false)
  await expect(
    linkCompany(staff.db, agency.id, company, client.id),
  ).rejects.toThrow(ClientRefused)
  expect(ids(await clientMessages(staff.db, client.id, 1))).toEqual(
    idsOf(second.id),
  )
})

test('staff can’t link another agency’s company, or a company to another agency’s client', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  const other = await newAgencyWithoutFake()
  await readConnection(agency.admin, agency.connectionId, now)
  const staff = await newStaff(agency.id)
  const outsider = await newStaff(other.id)
  const theirs = await addClient(
    outsider.db,
    other.id,
    'Riverstone Pest Control',
  )
  const ours = await addClient(staff.db, agency.id, 'Silverleaf Landscaping')
  const company = { connectionId: agency.connectionId, companyId: 'co_1' }

  await expect(
    linkCompany(staff.db, agency.id, company, theirs.id),
  ).rejects.toThrow(ClientRefused)
  await expect(
    linkCompany(outsider.db, other.id, company, theirs.id),
  ).rejects.toThrow(ClientRefused)
  expect(await listCompanies(outsider.db)).toEqual([])
  expect((await unassignedMessages(outsider.db, 1)).total).toBe(0)

  await linkCompany(staff.db, agency.id, company, ours.id)
  expect((await clientMessages(outsider.db, ours.id, 1)).total).toBe(0)
  // Unlinking another agency's company changes nothing.
  await linkCompany(outsider.db, other.id, company, null)
  expect((await clientMessages(staff.db, ours.id, 1)).total).toBeGreaterThan(0)
})
