// A client's Leads and a Lead's conversation, on the database.

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { beforeAll, describe, expect, test } from 'vitest'

import { addClient, linkCompany } from '#/server/clients/clients'
import { openDatabase, schema } from '#/server/db/database'
import { keep } from '#/server/intake/deliveries'
import { deriveMessages } from '#/server/intake/messages'
import {
  conversationOf,
  leadsAndReachOutsOf,
  leadsOf,
} from '#/server/leads/leads'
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

const since = new Date('2026-03-01T00:00:00.000Z')

interface Made {
  id: string
  companyId: string
  contactNumber: string
  at: string
  direction: 'inbound' | 'outbound'
  source?: string
}

const call = (made: Made, status: 'answered' | 'missed') => ({
  id: made.id,
  companyId: made.companyId,
  trackingNumberId: `tn-${made.companyId}`,
  trackingNumber: '+15125550100',
  source: made.source ?? 'Google Ads',
  contactNumber: made.contactNumber,
  contactName: 'Avery Ashdown',
  direction: made.direction,
  status,
  startedAt: made.at,
  finishedAt: made.at,
  durationSeconds: status === 'answered' ? 60 : 0,
  hasRecording: false,
})

const text = (made: Made) => ({
  id: made.id,
  companyId: made.companyId,
  trackingNumberId: `tn-${made.companyId}`,
  trackingNumber: '+15125550101',
  source: made.source ?? 'Website',
  contactNumber: made.contactNumber,
  direction: made.direction,
  body: `Words of ${made.id}`,
  sentAt: made.at,
})

async function take(
  db: Database,
  request: string,
  data: ReadonlyArray<unknown>,
): Promise<void> {
  const delivery = await keep(db, {
    channel: 'api',
    request,
    httpStatus: 200,
    signature: null,
    body: JSON.stringify({ data, page: 1, hasMore: false }),
    contentType: 'application/json',
    accepted: true,
    refusal: null,
  })
  await deriveMessages(db, delivery)
}

/** A client with two companies, and one person who reached both under their number written three ways. */
async function withAPerson(): Promise<{ db: Database; clientId: number }> {
  const db = await freshDatabase()
  const added = await addClient(db, {
    name: 'Northwind Roofing',
    addedBy: null,
  })
  if (!added.done) throw new Error(added.problem)
  await linkCompany(db, {
    companyId: 'co-1',
    clientId: added.id,
    linkedBy: null,
  })
  await linkCompany(db, {
    companyId: 'co-2',
    clientId: added.id,
    linkedBy: null,
  })
  await take(db, 'GET /v1/calls?since=x', [
    call(
      {
        id: 'c-1',
        companyId: 'co-1',
        contactNumber: '+15125550142',
        at: '2026-03-02T10:00:00.000Z',
        direction: 'inbound',
        source: 'Yard Signs',
      },
      'missed',
    ),
    call(
      {
        id: 'c-2',
        companyId: 'co-2',
        contactNumber: '(512) 555-0142',
        at: '2026-03-02T12:00:00.000Z',
        direction: 'outbound',
      },
      'answered',
    ),
    call(
      {
        id: 'c-3',
        companyId: 'co-1',
        contactNumber: '+15125550199',
        at: '2026-03-03T09:00:00.000Z',
        direction: 'inbound',
      },
      'missed',
    ),
    // Before the period: someone the client hasn't heard from since.
    call(
      {
        id: 'c-4',
        companyId: 'co-1',
        contactNumber: '+15125550177',
        at: '2026-02-01T09:00:00.000Z',
        direction: 'inbound',
      },
      'answered',
    ),
    // Another company's, not the client's.
    call(
      {
        id: 'c-5',
        companyId: 'co-3',
        contactNumber: '+15125550142',
        at: '2026-03-03T09:00:00.000Z',
        direction: 'inbound',
      },
      'missed',
    ),
  ])
  await take(db, 'GET /v1/texts?since=x', [
    text({
      id: 't-1',
      companyId: 'co-2',
      contactNumber: '512.555.0142',
      at: '2026-03-02T11:00:00.000Z',
      direction: 'inbound',
    }),
    text({
      id: 't-2',
      companyId: 'co-1',
      contactNumber: '+15125550142',
      at: '2026-03-04T08:00:00.000Z',
      direction: 'inbound',
    }),
  ])
  return { db, clientId: added.id }
}

describe("a client's Leads", () => {
  test('one person is one Lead, however many times and from whichever of its numbers', async () => {
    const { db, clientId } = await withAPerson()
    const leads = await leadsOf(db, clientId, since)
    expect(leads.map((lead) => lead.number)).toEqual([
      '+15125550142',
      '+15125550199',
    ])
    const [avery] = leads
    expect(avery).toMatchObject({
      name: 'Avery Ashdown',
      // Contact by the call back, then a text from them with no reply.
      state: 'needs-follow-up',
      source: 'Yard Signs',
      firstAt: '2026-03-02T10:00:00.000Z',
      latestAt: '2026-03-04T08:00:00.000Z',
      isNew: true,
    })
    expect(leads[1]?.state).toBe('never-reached')
  })

  test('reading them again makes no second Lead', async () => {
    const { db, clientId } = await withAPerson()
    const first = await leadsOf(db, clientId, since)
    const again = await leadsOf(db, clientId, since)
    expect(again.map((lead) => lead.id)).toEqual(first.map((lead) => lead.id))
    expect(await db.select().from(schema.leads)).toHaveLength(2)
  })

  test('a person who first reached out before the period is not New', async () => {
    const { db, clientId } = await withAPerson()
    const leads = await leadsOf(db, clientId, new Date('2026-03-02T11:00:00Z'))
    expect(leads.find((l) => l.number === '+15125550142')?.isNew).toBe(false)
  })

  test('someone the client only called or texted in the period is not one of them', async () => {
    const { db, clientId } = await withAPerson()
    await take(db, 'GET /v1/calls?since=y', [
      call(
        {
          id: 'c-out',
          companyId: 'co-1',
          contactNumber: '+15125550188',
          at: '2026-03-05T09:00:00.000Z',
          direction: 'outbound',
        },
        'answered',
      ),
    ])
    await take(db, 'GET /v1/texts?since=y', [
      text({
        id: 't-out',
        companyId: 'co-1',
        contactNumber: '+15125550166',
        at: '2026-03-05T10:00:00.000Z',
        direction: 'outbound',
      }),
    ])
    const numbers = (await leadsOf(db, clientId, since)).map((l) => l.number)
    expect(numbers).toEqual(['+15125550142', '+15125550199'])
  })

  test('someone who last reached out before the period is not one of them, though the client reached them in it', async () => {
    const { db, clientId } = await withAPerson()
    // +15125550177 last called in February; the client calls them back in the period.
    await take(db, 'GET /v1/calls?since=y', [
      call(
        {
          id: 'c-back',
          companyId: 'co-1',
          contactNumber: '+15125550177',
          at: '2026-03-05T09:00:00.000Z',
          direction: 'outbound',
        },
        'answered',
      ),
    ])
    const numbers = (await leadsOf(db, clientId, since)).map((l) => l.number)
    expect(numbers).not.toContain('+15125550177')
  })

  test('New and Source are from their first call or text to the client, not the client reaching them first', async () => {
    const { db, clientId } = await withAPerson()
    await take(db, 'GET /v1/calls?since=y', [
      // The client called them before the period, from a number of its own.
      call(
        {
          id: 'c-first',
          companyId: 'co-1',
          contactNumber: '+15125550155',
          at: '2026-02-10T09:00:00.000Z',
          direction: 'outbound',
          source: 'Outbound Line',
        },
        'answered',
      ),
    ])
    await take(db, 'GET /v1/texts?since=y', [
      text({
        id: 't-in',
        companyId: 'co-1',
        contactNumber: '+15125550155',
        at: '2026-03-05T10:00:00.000Z',
        direction: 'inbound',
        source: 'Website',
      }),
    ])
    const leads = await leadsOf(db, clientId, since)
    expect(leads.find((l) => l.number === '+15125550155')).toMatchObject({
      state: 'needs-follow-up',
      source: 'Website',
      firstAt: '2026-02-10T09:00:00.000Z',
      firstInAt: '2026-03-05T10:00:00.000Z',
      isNew: true,
    })
  })

  test('the database refuses a second Lead for the same client and number', async () => {
    const { db, clientId } = await withAPerson()
    await leadsOf(db, clientId, since)
    await expect(
      db.insert(schema.leads).values({ clientId, number: '+15125550142' }),
    ).rejects.toThrow()
  })
})

describe("a Lead's conversation", () => {
  test('their calls and texts together in time order, both ways', async () => {
    const { db, clientId } = await withAPerson()
    const [avery] = await leadsOf(db, clientId, since)
    if (avery === undefined) throw new Error('no Lead')
    const found = await conversationOf(db, clientId, avery.id, since)
    expect(found?.messages.map((m) => [m.id, m.kind, m.direction])).toEqual([
      ['c-1', 'call', 'inbound'],
      ['t-1', 'text', 'inbound'],
      ['c-2', 'call', 'outbound'],
      ['t-2', 'text', 'inbound'],
    ])
  })

  test("another client's Lead is not found", async () => {
    const { db, clientId } = await withAPerson()
    const [avery] = await leadsOf(db, clientId, since)
    if (avery === undefined) throw new Error('no Lead')
    expect(await conversationOf(db, clientId + 1, avery.id, since)).toBeNull()
  })
})

describe('people reaching out to a client', () => {
  test('each call or text from a person, under their number in one form, not the client calling them', async () => {
    const { db, clientId } = await withAPerson()
    const read = await leadsAndReachOutsOf(
      db,
      clientId,
      since,
      new Date('2026-01-01T00:00:00.000Z'),
    )
    expect(read.leads).toEqual(await leadsOf(db, clientId, since))
    expect(read.reachOuts).toEqual([
      { person: '+15125550177', occurredAt: '2026-02-01T09:00:00.000Z' },
      { person: '+15125550142', occurredAt: '2026-03-02T10:00:00.000Z' },
      { person: '+15125550142', occurredAt: '2026-03-02T11:00:00.000Z' },
      { person: '+15125550199', occurredAt: '2026-03-03T09:00:00.000Z' },
      { person: '+15125550142', occurredAt: '2026-03-04T08:00:00.000Z' },
    ])
  })
})
