import { expect, test } from 'vitest'
import { byAttention } from '../../src/domain/dashboard.ts'
import type { DashboardRow } from '../../src/domain/dashboard.ts'
import { leadCounts } from '../../src/domain/lead.ts'
import {
  addClient,
  linkCompany,
  setClientActive,
  unassignedMessages,
} from '../../src/server/clients.ts'
import { agencyDashboard } from '../../src/server/dashboard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { clientLeads } from '../../src/server/leads.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')

const row = (
  name: string,
  neverReached: number,
  needsFollowUp: number,
  latestAt: string | null,
): DashboardRow => ({
  clientId: name,
  name,
  counts: {
    all: neverReached + needsFollowUp,
    'never-reached': neverReached,
    'needs-follow-up': needsFollowUp,
    reached: 0,
  },
  latestAt,
})

test('the client that needs attention most comes first: most never reached, then most to follow up, then heard from latest, then by name', () => {
  const rows = byAttention([
    row('Quiet', 0, 0, null),
    row('Alder', 0, 0, null),
    row('Follow', 0, 4, '2026-11-01T00:00:00.000Z'),
    row('Older', 2, 1, '2026-11-01T00:00:00.000Z'),
    row('Newer', 2, 1, '2026-11-20T00:00:00.000Z'),
    row('Most', 5, 0, '2026-10-01T00:00:00.000Z'),
    row('Heard', 0, 0, '2026-11-02T00:00:00.000Z'),
  ])
  expect(rows.map((each) => each.name)).toEqual([
    'Most',
    'Newer',
    'Older',
    'Follow',
    'Heard',
    'Alder',
    'Quiet',
  ])
})

test('every active client has a row with its Leads page’s numbers, even with no company linked; inactive clients have none; Unassigned is counted', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await readConnection(agency.admin, agency.connectionId, now)
  const staff = await newStaff(agency.id)
  // The third company stays unlinked, so its calls and texts wait in Unassigned.
  const [first, second] = await agency.account.companies()
  if (!first || !second) throw new Error('the account has too few companies')
  const link = async (companyId: string, clientId: string): Promise<void> => {
    await linkCompany(
      staff.db,
      agency.id,
      { connectionId: agency.connectionId, companyId },
      clientId,
    )
  }
  const linked = await addClient(staff.db, agency.id, first.name)
  await link(first.id, linked.id)
  const other = await addClient(staff.db, agency.id, second.name)
  await link(second.id, other.id)
  const empty = await addClient(staff.db, agency.id, 'Nothing Linked Yet')
  const gone = await addClient(staff.db, agency.id, 'Gone Quiet')
  await setClientActive(staff.db, gone.id, false)

  const dashboard = await agencyDashboard(staff.db, now)
  expect(dashboard.until).toBe(now.toISOString())
  expect(dashboard.rows.map((each) => each.clientId).sort()).toEqual(
    [linked.id, other.id, empty.id].sort(),
  )
  for (const client of [linked, other, empty]) {
    const shown = dashboard.rows.find((each) => each.clientId === client.id)
    expect(shown?.counts).toEqual(
      (await clientLeads(staff.db, client.id, now)).counts,
    )
  }
  expect(dashboard.rows).toEqual(byAttention(dashboard.rows))
  expect(dashboard.rows[0]?.counts['never-reached']).toBeGreaterThan(0)

  const linkedRow = dashboard.rows.find((each) => each.clientId === linked.id)
  const latestIn = (await agency.account.calls())
    .filter(
      (call) => call.companyId === first.id && call.direction === 'inbound',
    )
    .map((call) => call.startedAt)
    .concat(
      (await agency.account.texts())
        .filter(
          (text) => text.companyId === first.id && text.direction === 'inbound',
        )
        .map((text) => text.sentAt),
    )
    .sort()
    .at(-1)
  expect(linkedRow?.latestAt).toBe(latestIn)
  expect(dashboard.rows.at(-1)).toEqual({
    clientId: empty.id,
    name: 'Nothing Linked Yet',
    counts: leadCounts([]),
    latestAt: null,
  })

  expect(dashboard.unassigned).toBeGreaterThan(0)
  expect(dashboard.unassigned).toBe(
    (await unassignedMessages(staff.db, 1)).total,
  )

  const outsider = await newStaff((await newAgency(onTestFinished, { now })).id)
  expect(await agencyDashboard(outsider.db, now)).toEqual({
    since: '2026-10-31T12:00:00.000Z',
    until: now.toISOString(),
    rows: [],
    unassigned: 0,
  })
})
