import { expect, test } from 'vitest'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { agencyDashboard } from '../../src/server/dashboard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { clientLeads } from '../../src/server/leads.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

test('a client with only historical messages keeps its dashboard row and latest inbound time, with zero people in the last 30 days', async ({
  onTestFinished,
}) => {
  const historicalRead = new Date('2025-01-15T12:00:00Z')
  const agency = await newAgency(onTestFinished, { now: historicalRead })
  await readConnection(agency.admin, agency.connectionId, historicalRead)
  const staff = await newStaff(agency.id)
  const [company] = await agency.account.companies()
  if (!company) throw new Error('the account has no companies')
  const client = await addClient(staff.db, historicalRead, 'Alder Electric')
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: company.id },
    client.id,
  )

  const dashboard = await agencyDashboard(staff.db)
  const row = dashboard.rows.find((each) => each.clientId === client.id)
  expect(row?.latestAt).toMatch(/^202[45]-/)
  expect((await clientLeads(staff.db, client.id)).counts).toEqual(row?.counts)
  expect(row?.counts).toMatchObject({
    all: 0,
    'never-reached': 0,
    'needs-follow-up': 0,
  })
})

test('an active client without a linked company still has a zero row', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished)
  const staff = await newStaff(agency.id)
  const client = await addClient(
    staff.db,
    new Date('2026-11-30T12:00:00Z'),
    'Willow Electric',
  )

  expect((await agencyDashboard(staff.db)).rows).toMatchObject([
    { clientId: client.id, counts: { all: 0 }, latestAt: null },
  ])
})
