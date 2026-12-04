// Clients and the call tracker companies linked to them, on the database.

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { beforeAll, describe, expect, test } from 'vitest'

import {
  addClient,
  linkCompany,
  listClients,
  listCompanies,
  messagesOf,
  renameClient,
  setClientActive,
  switcherClients,
  unlinkCompany,
} from '#/server/clients/clients'
import { openDatabase, schema } from '#/server/db/database'
import { keep } from '#/server/intake/deliveries'
import { deriveMessages } from '#/server/intake/messages'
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

const text = (id: string, companyId: string, sentAt: string) => ({
  id,
  companyId,
  trackingNumberId: `tn-${companyId}`,
  trackingNumber: '+15125550100',
  source: 'Google Ads',
  contactNumber: '+15125550142',
  direction: 'inbound',
  body: `Hello from ${id}`,
  sentAt,
})

/** A database where the call tracker has listed two companies and sent texts from both. */
async function withCompanies(): Promise<Database> {
  const db = await freshDatabase()
  await keep(db, {
    channel: 'api',
    request: 'GET /v1/companies',
    httpStatus: 200,
    signature: null,
    body: JSON.stringify({
      data: [
        { id: 'co-1', name: 'Northwind Roofing' },
        { id: 'co-2', name: 'Bluebird Plumbing' },
      ],
    }),
    contentType: 'application/json',
    accepted: true,
    refusal: null,
  })
  const texts = await keep(db, {
    channel: 'api',
    request: 'GET /v1/texts?page=1',
    httpStatus: 200,
    signature: null,
    body: JSON.stringify({
      data: [
        text('t-1', 'co-1', '2026-03-01T10:00:00.000Z'),
        text('t-2', 'co-1', '2026-03-01T11:00:00.000Z'),
        text('t-3', 'co-2', '2026-03-01T12:00:00.000Z'),
        text('t-4', 'co-3', '2026-03-01T13:00:00.000Z'),
      ],
      page: 1,
      hasMore: false,
    }),
    contentType: 'application/json',
    accepted: true,
    refusal: null,
  })
  await deriveMessages(db, texts)
  return db
}

const ids = async (
  db: Database,
  owner: Parameters<typeof messagesOf>[1],
): Promise<Array<string>> =>
  (await messagesOf(db, owner, { limit: 100 })).messages
    .map((m) => m.id)
    .slice()
    .sort()

async function added(db: Database, name: string): Promise<number> {
  const result = await addClient(db, { name, addedBy: null })
  if (!result.done) throw new Error(result.problem)
  return result.id
}

describe('a client', () => {
  test('is added active, renamed and marked inactive', async () => {
    const db = await freshDatabase()
    const id = await added(db, '  Acme   Roofing ')
    expect(
      await renameClient(db, { id, name: 'Acme Roofing & Gutters', by: null }),
    ).toEqual({
      done: true,
    })
    await setClientActive(db, { id, active: false, by: null })
    expect(await listClients(db)).toMatchObject([
      { id, name: 'Acme Roofing & Gutters', active: false },
    ])
  })

  test('needs a name no other client has, whatever the case', async () => {
    const db = await freshDatabase()
    const first = await added(db, 'Acme Roofing')
    const second = await added(db, 'Zeta Plumbing')
    expect(
      await addClient(db, { name: 'acme roofing', addedBy: null }),
    ).toEqual({
      done: false,
      problem: 'There is already a client called acme roofing',
    })
    expect(await addClient(db, { name: '   ', addedBy: null })).toEqual({
      done: false,
      problem: 'Give the client a name',
    })
    expect(
      await renameClient(db, { id: second, name: 'ACME ROOFING', by: null }),
    ).toMatchObject({
      done: false,
    })
    // Its own name, in another case, is fine.
    expect(
      await renameClient(db, { id: first, name: 'ACME Roofing', by: null }),
    ).toEqual({
      done: true,
    })
  })
})

describe('linking a company', () => {
  test("moves its calls and texts from Unassigned to the client's, and unlinking moves them back", async () => {
    const db = await withCompanies()
    const acme = await added(db, 'Acme Roofing')
    expect(await ids(db, 'unassigned')).toEqual(['t-1', 't-2', 't-3', 't-4'])

    await linkCompany(db, { companyId: 'co-1', clientId: acme, linkedBy: null })
    expect(await ids(db, { clientId: acme })).toEqual(['t-1', 't-2'])
    expect(await ids(db, 'unassigned')).toEqual(['t-3', 't-4'])
    expect(await listClients(db)).toMatchObject([
      { name: 'Acme Roofing', companyNames: ['Northwind Roofing'], texts: 2 },
    ])

    await unlinkCompany(db, 'co-1')
    expect(await ids(db, { clientId: acme })).toEqual([])
    expect(await ids(db, 'unassigned')).toEqual(['t-1', 't-2', 't-3', 't-4'])
  })

  test('loses no call or text, and changes none', async () => {
    const db = await withCompanies()
    const before = await db.select().from(schema.messages)
    const acme = await added(db, 'Acme Roofing')
    const zeta = await added(db, 'Zeta Plumbing')

    await linkCompany(db, { companyId: 'co-1', clientId: acme, linkedBy: null })
    await linkCompany(db, { companyId: 'co-2', clientId: zeta, linkedBy: null })
    // Linked again, to another client: a company has one client at most.
    await linkCompany(db, { companyId: 'co-2', clientId: acme, linkedBy: null })
    const everywhere = [
      ...(await ids(db, { clientId: acme })),
      ...(await ids(db, { clientId: zeta })),
      ...(await ids(db, 'unassigned')),
    ]
      .slice()
      .sort()
    expect(everywhere).toEqual(['t-1', 't-2', 't-3', 't-4'])
    expect(await ids(db, { clientId: zeta })).toEqual([])

    await unlinkCompany(db, 'co-1')
    await unlinkCompany(db, 'co-2')
    expect(await db.select().from(schema.messages)).toEqual(before)
  })

  test("of an inactive client keeps its calls and texts the client's", async () => {
    const db = await withCompanies()
    const acme = await added(db, 'Acme Roofing')
    await linkCompany(db, { companyId: 'co-1', clientId: acme, linkedBy: null })
    await setClientActive(db, { id: acme, active: false, by: null })
    expect(await ids(db, { clientId: acme })).toEqual(['t-1', 't-2'])
  })
})

describe('a list of calls and texts', () => {
  const page = async (
    db: Database,
    window: Parameters<typeof messagesOf>[2],
  ): Promise<{ total: number; ids: Array<string> }> => {
    const { total, messages } = await messagesOf(db, 'unassigned', window)
    return { total, ids: messages.map((m) => m.id) }
  }

  test('comes a page at a time, newest first, and every one is on some page', async () => {
    const db = await withCompanies()
    expect(await page(db, { limit: 3 })).toEqual({
      total: 4,
      ids: ['t-4', 't-3', 't-2'],
    })
    expect(await page(db, { limit: 3, offset: 3 })).toEqual({
      total: 4,
      ids: ['t-1'],
    })
  })

  test('leaves out, and does not count, those before when it starts', async () => {
    const db = await withCompanies()
    expect(
      await page(db, {
        limit: 10,
        since: new Date('2026-03-01T11:00:00.000Z'),
      }),
    ).toEqual({ total: 3, ids: ['t-4', 't-3', 't-2'] })
  })
})

describe('the call tracker companies', () => {
  test('are those it lists and any a text came in from, each with its client', async () => {
    const db = await withCompanies()
    const acme = await added(db, 'Acme Roofing')
    await linkCompany(db, { companyId: 'co-2', clientId: acme, linkedBy: null })
    expect(await listCompanies(db)).toEqual([
      {
        id: 'co-2',
        name: 'Bluebird Plumbing',
        client: { id: acme, name: 'Acme Roofing' },
        calls: 0,
        texts: 1,
      },
      { id: 'co-3', name: 'co-3', client: null, calls: 0, texts: 1 },
      {
        id: 'co-1',
        name: 'Northwind Roofing',
        client: null,
        calls: 0,
        texts: 2,
      },
    ])
    expect(await switcherClients(db)).toEqual([
      { id: acme, name: 'Acme Roofing', active: true, companies: 1 },
    ])
  })
})
