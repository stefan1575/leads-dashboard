// The agency's Dashboard, on the database.

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { beforeAll, describe, expect, test } from 'vitest'

import {
  addClient,
  linkCompany,
  setClientActive,
} from '#/server/clients/clients'
import { dashboardOf } from '#/server/dashboard/dashboard'
import { openDatabase, schema } from '#/server/db/database'
import { keep } from '#/server/intake/deliveries'
import { deriveMessages } from '#/server/intake/messages'
import { leadsOf } from '#/server/leads/leads'
import { periodStart } from '#/domain/client'
import { tabCounts } from '#/domain/lead'
import type { Database } from '#/server/db/database'

let migrated: Database
beforeAll(async () => {
  migrated = await openDatabase('memory')
}, 30_000)

async function freshDatabase(): Promise<Database> {
  const client = await migrated.$client.clone()
  if (!(client instanceof PGlite)) throw new Error('a copy of PGlite is PGlite')
  return drizzle({ client, schema })
}

const now = new Date('2026-03-10T12:00:00.000Z')

const call = (
  id: string,
  companyId: string,
  contactNumber: string,
  at: string,
  direction: 'inbound' | 'outbound',
  status: 'answered' | 'missed',
) => ({
  id,
  companyId,
  trackingNumberId: `tn-${companyId}`,
  trackingNumber: '+15125550100',
  source: 'Google Ads',
  contactNumber,
  contactName: 'Avery Ashdown',
  direction,
  status,
  startedAt: at,
  finishedAt: at,
  durationSeconds: status === 'answered' ? 60 : 0,
  hasRecording: false,
})

async function takeCalls(
  db: Database,
  data: ReadonlyArray<unknown>,
): Promise<void> {
  const delivery = await keep(db, {
    channel: 'api',
    request: 'GET /v1/calls?since=x',
    httpStatus: 200,
    signature: null,
    body: JSON.stringify({ data, page: 1, hasMore: false }),
    contentType: 'application/json',
    accepted: true,
    refusal: null,
  })
  await deriveMessages(db, delivery)
}

async function addAClient(db: Database, name: string): Promise<number> {
  const added = await addClient(db, { name, addedBy: null })
  if (!added.done) throw new Error(added.problem)
  return added.id
}

/** Three clients and calls to each, and one company linked to nobody. */
async function agency() {
  const db = await freshDatabase()
  // Named to sort last by name: it comes first only by who needs attention most.
  const busy = await addAClient(db, 'Waiting Plumbing')
  const calm = await addAClient(db, 'Calm Roofing')
  const unlinked = await addAClient(db, 'Unlinked Gardens')
  const quiet = await addAClient(db, 'Quiet Electric')
  const gone = await addAClient(db, 'Gone Painting')
  for (const [companyId, clientId] of [
    ['co-busy', busy],
    ['co-calm', calm],
    ['co-quiet', quiet],
    ['co-gone', gone],
  ] as const)
    await linkCompany(db, { companyId, clientId, linkedBy: null })
  await setClientActive(db, { id: gone, active: false, by: null })
  await takeCalls(db, [
    // Busy: two never reached, one reached and since waiting, one reached.
    call(
      'b1',
      'co-busy',
      '+15125550101',
      '2026-03-01T10:00:00.000Z',
      'inbound',
      'missed',
    ),
    call(
      'b2',
      'co-busy',
      '+15125550102',
      '2026-03-02T10:00:00.000Z',
      'inbound',
      'missed',
    ),
    call(
      'b3',
      'co-busy',
      '+15125550103',
      '2026-03-03T10:00:00.000Z',
      'inbound',
      'answered',
    ),
    call(
      'b4',
      'co-busy',
      '+15125550103',
      '2026-03-05T10:00:00.000Z',
      'inbound',
      'missed',
    ),
    call(
      'b5',
      'co-busy',
      '+15125550104',
      '2026-03-06T10:00:00.000Z',
      'inbound',
      'answered',
    ),
    // The client calling someone is not their latest call or text coming in.
    call(
      'b6',
      'co-busy',
      '+15125550104',
      '2026-03-07T10:00:00.000Z',
      'outbound',
      'answered',
    ),
    // Calm: one reached.
    call(
      'c1',
      'co-calm',
      '+15125550201',
      '2026-03-04T10:00:00.000Z',
      'inbound',
      'answered',
    ),
    // Quiet: only before the period.
    call(
      'q1',
      'co-quiet',
      '+15125550301',
      '2026-01-04T10:00:00.000Z',
      'inbound',
      'missed',
    ),
    // Gone, inactive.
    call(
      'g1',
      'co-gone',
      '+15125550401',
      '2026-03-04T10:00:00.000Z',
      'inbound',
      'missed',
    ),
    // Nobody's: Unassigned.
    call(
      'u1',
      'co-nobody',
      '+15125550501',
      '2026-03-04T10:00:00.000Z',
      'inbound',
      'missed',
    ),
    call(
      'u2',
      'co-nobody',
      '+15125550502',
      '2026-03-05T10:00:00.000Z',
      'inbound',
      'missed',
    ),
  ])
  return { db, ids: { busy, calm, unlinked, quiet } }
}

describe('the Dashboard', () => {
  test("each client's numbers are its Leads page's", async () => {
    const { db } = await agency()
    const { clients } = await dashboardOf(db, now)
    for (const row of clients) {
      const counts = tabCounts(await leadsOf(db, row.id, periodStart(now)))
      expect(row).toMatchObject({
        reachedOut: counts.all,
        neverReached: counts['never-reached'],
        needsFollowUp: counts['needs-follow-up'],
      })
    }
    expect(
      clients.find((row) => row.name === 'Waiting Plumbing'),
    ).toMatchObject({
      reachedOut: 4,
      neverReached: 2,
      needsFollowUp: 1,
      latestInAt: '2026-03-06T10:00:00.000Z',
    })
  })

  test('every active client has a row, with no company linked or nothing in the period, by who needs attention most', async () => {
    const { db } = await agency()
    const { clients } = await dashboardOf(db, now)
    expect(clients.map((row) => row.name)).toEqual([
      'Waiting Plumbing',
      'Calm Roofing',
      'Quiet Electric',
      'Unlinked Gardens',
    ])
    expect(clients.find((row) => row.name === 'Quiet Electric')).toMatchObject({
      reachedOut: 0,
      neverReached: 0,
      needsFollowUp: 0,
      latestInAt: '2026-01-04T10:00:00.000Z',
    })
    expect(
      clients.find((row) => row.name === 'Unlinked Gardens'),
    ).toMatchObject({ companies: 0, reachedOut: 0, latestInAt: null })
  })

  test('counts the calls and texts waiting in Unassigned', async () => {
    const { db } = await agency()
    expect((await dashboardOf(db, now)).unassigned).toBe(2)
  })
})
