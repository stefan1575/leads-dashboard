// A client's setup on the database: its details, its numbers as the call
// tracker lists them, and a history of every change.

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { beforeAll, describe, expect, test } from 'vitest'

import {
  addClient,
  linkCompany,
  renameClient,
  setClientActive,
} from '#/server/clients/clients'
import { openDatabase, schema } from '#/server/db/database'
import { keep } from '#/server/intake/deliveries'
import { deriveMessages } from '#/server/intake/messages'
import { clientSetup, saveDetails, saveNumber } from '#/server/setup/setup'
import { addStaff } from '#/server/staff/staff'
import type { Database } from '#/server/db/database'
import type { DetailEdit } from '#/server/setup/setup'

let migrated: Database
beforeAll(async () => {
  migrated = await openDatabase('memory')
}, 30_000)

async function freshDatabase(): Promise<Database> {
  const client = await migrated.$client.clone()
  if (!(client instanceof PGlite)) throw new Error('a copy of PGlite is PGlite')
  return drizzle({ client, schema })
}

const answer = (request: string, data: unknown) => ({
  channel: 'api' as const,
  request,
  httpStatus: 200,
  signature: null,
  body: JSON.stringify(data),
  contentType: 'application/json',
  accepted: true,
  refusal: null,
})

const number = (
  id: string,
  companyId: string,
  digits: string,
  active = true,
) => ({
  id,
  companyId,
  number: `+1512555${digits}`,
  source: `Source ${id}`,
  active,
})

/** A client linked to co-1, whose call tracker lists three numbers for co-1 and one for co-2, and a call on one. */
async function withClient(): Promise<{
  db: Database
  id: number
  staffId: number
}> {
  const db = await freshDatabase()
  const { staff } = await addStaff(db, {
    email: 'setup@example.test',
    addedBy: null,
    now: new Date(),
  })
  const added = await addClient(db, {
    name: 'Acme Roofing',
    addedBy: staff.id,
  })
  if (!added.done) throw new Error(added.problem)
  await linkCompany(db, {
    companyId: 'co-1',
    clientId: added.id,
    linkedBy: null,
  })
  await keep(
    db,
    answer('GET /v1/companies', {
      data: [
        { id: 'co-1', name: 'Acme at the call tracker' },
        { id: 'co-2', name: 'Someone else' },
      ],
    }),
  )
  await keep(
    db,
    answer('GET /v1/numbers', {
      data: [
        number('n-1', 'co-1', '0101'),
        number('n-2', 'co-1', '0102'),
        number('n-3', 'co-1', '0103', false),
        number('n-4', 'co-2', '0104'),
      ],
    }),
  )
  const calls = await keep(
    db,
    answer('GET /v1/calls?page=1', {
      data: [
        {
          id: 'CA1',
          companyId: 'co-1',
          trackingNumberId: 'n-1',
          trackingNumber: '+15125550101',
          source: 'Source n-1',
          contactNumber: '+15125550142',
          contactName: 'Someone',
          direction: 'inbound',
          status: 'answered',
          startedAt: '2026-03-01T10:00:00.000Z',
          finishedAt: '2026-03-01T10:01:00.000Z',
          durationSeconds: 60,
          hasRecording: false,
        },
      ],
      page: 1,
      hasMore: false,
    }),
  )
  await deriveMessages(db, calls)
  return { db, id: added.id, staffId: staff.id }
}

/** A number's settings before anyone types any. */
const unset = { shownWhere: [], ringsTo: '' }

async function setupOf(db: Database, id: number) {
  const setup = await clientSetup(db, id)
  if (setup === null) throw new Error('no such client')
  return setup
}

describe('the numbers', () => {
  test('from a list kept before the call tracker said which take calls are taken to take them', async () => {
    const { db, id } = await withClient()
    const old = {
      id: 'n-1',
      companyId: 'co-1',
      number: '+15125550101',
      source: 'Source n-1',
    }
    await keep(db, answer('GET /v1/numbers', { data: [old] }))
    expect(
      (await setupOf(db, id)).numbers.map((n) => ({
        id: n.id,
        active: n.active,
      })),
    ).toEqual([{ id: 'n-1', active: true }])
  })

  test("are the call tracker's for the client's companies, active or not, called or not", async () => {
    const { db, id } = await withClient()
    const { numbers } = await setupOf(db, id)
    expect(
      numbers.map((n) => ({ id: n.id, active: n.active, calls: n.calls })),
    ).toEqual([
      { id: 'n-1', active: true, calls: 1 },
      { id: 'n-2', active: true, calls: 0 },
      { id: 'n-3', active: false, calls: 0 },
    ])
  })

  test("follow the call tracker's newest list: one it drops is gone, one it adds is there", async () => {
    const { db, id } = await withClient()
    await keep(
      db,
      answer('GET /v1/numbers', {
        data: [number('n-2', 'co-1', '0102'), number('n-5', 'co-1', '0105')],
      }),
    )
    expect((await setupOf(db, id)).numbers.map((n) => n.id)).toEqual([
      'n-2',
      'n-5',
    ])
  })

  test("can't be given settings for a number the call tracker doesn't list for the client", async () => {
    const { db, id, staffId } = await withClient()
    for (const numberId of ['n-4', 'n-99'])
      expect(
        await saveNumber(db, {
          clientId: id,
          numberId,
          from: unset,
          typed: { shownWhere: 'Website', ringsTo: '' },
          by: staffId,
        }),
      ).toMatchObject({ done: false })
    expect(await db.select().from(schema.numberSetup)).toEqual([])
  })

  test('one shown in more than one place is flagged', async () => {
    const { db, id, staffId } = await withClient()
    expect(
      await saveNumber(db, {
        clientId: id,
        numberId: 'n-2',
        from: unset,
        typed: { shownWhere: 'Website\nTruck wrap', ringsTo: '512 555 0100' },
        by: staffId,
      }),
    ).toEqual({ done: true })
    const { numbers } = await setupOf(db, id)
    expect(numbers.find((n) => n.id === 'n-2')).toMatchObject({
      shownWhere: ['Website', 'Truck wrap'],
      ringsTo: '+15125550100',
      flagged: true,
    })
    expect(numbers.find((n) => n.id === 'n-1')?.flagged).toBe(false)
  })

  test('a rings-to that is not a phone number is refused', async () => {
    const { db, id, staffId } = await withClient()
    expect(
      await saveNumber(db, {
        clientId: id,
        numberId: 'n-1',
        from: unset,
        typed: { shownWhere: '', ringsTo: 'the office' },
        by: staffId,
      }),
    ).toMatchObject({ done: false })
  })
})

describe('the business details', () => {
  test('a save leaves a detail it does not name as it is', async () => {
    const { db, id, staffId } = await withClient()
    await saveDetails(db, {
      clientId: id,
      edit: { field: 'trade', from: '', to: 'Commercial electrical' },
      by: staffId,
    })
    expect(
      await saveDetails(db, {
        clientId: id,
        edit: { field: 'serviceArea', from: '', to: 'Cedar Park' },
        by: staffId,
      }),
    ).toEqual({ done: true })
    expect((await setupOf(db, id)).details).toMatchObject({
      trade: 'Commercial electrical',
      serviceArea: 'Cedar Park',
    })
  })

  test('a save from a page opened before another save of the same detail is refused, and says what it is now', async () => {
    const { db, id, staffId } = await withClient()
    await saveDetails(db, {
      clientId: id,
      edit: { field: 'trade', from: '', to: 'Commercial electrical' },
      by: staffId,
    })
    const stale = await saveDetails(db, {
      clientId: id,
      edit: { field: 'trade', from: '', to: 'Plumbing' },
      by: staffId,
    })
    expect(stale).toMatchObject({ done: false, now: 'Commercial electrical' })
    expect(stale).toHaveProperty(
      'problem',
      expect.stringContaining('Trade to “Commercial electrical”'),
    )
    // Saved again from what it is now, it is written.
    expect(
      await saveDetails(db, {
        clientId: id,
        edit: { field: 'trade', from: 'Commercial electrical', to: 'Plumbing' },
        by: staffId,
      }),
    ).toEqual({ done: true })
    const setup = await setupOf(db, id)
    expect(setup.details.trade).toBe('Plumbing')
    expect(
      setup.history.filter((entry) => entry.field === 'trade'),
    ).toHaveLength(2)
  })

  test('a save of what another save already made is no clash', async () => {
    const { db, id, staffId } = await withClient()
    const edit = { field: 'sites' as const, from: [], to: 'acme.test' }
    await saveDetails(db, { clientId: id, edit, by: staffId })
    expect(await saveDetails(db, { clientId: id, edit, by: staffId })).toEqual({
      done: true,
    })
  })
})

describe("a number's settings from a page opened before another save", () => {
  test('are written for a part the other save left alone', async () => {
    const { db, id, staffId } = await withClient()
    await saveNumber(db, {
      clientId: id,
      numberId: 'n-1',
      from: unset,
      typed: { shownWhere: 'Website', ringsTo: '' },
      by: staffId,
    })
    expect(
      await saveNumber(db, {
        clientId: id,
        numberId: 'n-1',
        from: unset,
        typed: { shownWhere: '', ringsTo: '512 555 0100' },
        by: staffId,
      }),
    ).toEqual({ done: true })
    expect(
      (await setupOf(db, id)).numbers.find((n) => n.id === 'n-1'),
    ).toMatchObject({ shownWhere: ['Website'], ringsTo: '+15125550100' })
  })

  test('are refused for a part the other save changed, which stays as it saved it', async () => {
    const { db, id, staffId } = await withClient()
    await saveNumber(db, {
      clientId: id,
      numberId: 'n-1',
      from: unset,
      typed: { shownWhere: 'Website', ringsTo: '' },
      by: staffId,
    })
    expect(
      await saveNumber(db, {
        clientId: id,
        numberId: 'n-1',
        from: unset,
        typed: { shownWhere: 'Truck wrap', ringsTo: '512 555 0100' },
        by: staffId,
      }),
    ).toMatchObject({
      done: false,
      now: { shownWhere: ['Website'], ringsTo: '' },
    })
    expect(
      (await setupOf(db, id)).numbers.find((n) => n.id === 'n-1'),
    ).toMatchObject({ shownWhere: ['Website'], ringsTo: '' })
  })
})

describe('the history', () => {
  test('has every change, with who, when, before and after, newest first', async () => {
    const { db, id, staffId } = await withClient()
    const started = new Date()
    const edits: Array<DetailEdit> = [
      { field: 'name', from: 'Acme Roofing', to: 'Acme Roofing' },
      { field: 'active', from: true, to: true },
      { field: 'trade', from: '', to: ' Roofing ' },
      { field: 'serviceArea', from: '', to: '' },
      { field: 'sites', from: [], to: 'acme.test\nacme-roofing.test' },
      { field: 'ownerName', from: '', to: 'Dana Fairbrook' },
    ]
    for (const edit of edits)
      expect(
        await saveDetails(db, { clientId: id, edit, by: staffId }),
      ).toEqual({ done: true })
    await saveNumber(db, {
      clientId: id,
      numberId: 'n-1',
      from: unset,
      typed: { shownWhere: 'Google Ads', ringsTo: '' },
      by: staffId,
    })
    await renameClient(db, { id, name: 'Acme Roofing Co', by: staffId })
    await setClientActive(db, { id, active: false, by: null })

    const setup = await setupOf(db, id)
    expect(setup.details).toEqual({
      name: 'Acme Roofing Co',
      active: false,
      trade: 'Roofing',
      serviceArea: '',
      sites: ['acme.test', 'acme-roofing.test'],
      ownerName: 'Dana Fairbrook',
    })
    expect(
      setup.history.map(({ by, field, number: n, before, after }) => ({
        by,
        field,
        number: n,
        before,
        after,
      })),
    ).toEqual([
      { by: null, field: 'active', number: null, before: true, after: false },
      {
        by: 'setup@example.test',
        field: 'name',
        number: null,
        before: 'Acme Roofing',
        after: 'Acme Roofing Co',
      },
      {
        by: 'setup@example.test',
        field: 'shownWhere',
        number: '+15125550101',
        before: [],
        after: ['Google Ads'],
      },
      {
        by: 'setup@example.test',
        field: 'ownerName',
        number: null,
        before: '',
        after: 'Dana Fairbrook',
      },
      {
        by: 'setup@example.test',
        field: 'sites',
        number: null,
        before: [],
        after: ['acme.test', 'acme-roofing.test'],
      },
      {
        by: 'setup@example.test',
        field: 'trade',
        number: null,
        before: '',
        after: 'Roofing',
      },
      {
        by: 'setup@example.test',
        field: 'added',
        number: null,
        before: null,
        after: 'Acme Roofing',
      },
    ])
    for (const entry of setup.history.slice(0, -1))
      expect(entry.at.getTime()).toBeGreaterThanOrEqual(started.getTime())
  })

  test('a save that changes nothing adds nothing to it', async () => {
    const { db, id, staffId } = await withClient()
    const typed = { shownWhere: 'Website', ringsTo: '' }
    await saveNumber(db, {
      clientId: id,
      numberId: 'n-1',
      from: unset,
      typed,
      by: staffId,
    })
    await saveNumber(db, {
      clientId: id,
      numberId: 'n-1',
      from: unset,
      typed,
      by: staffId,
    })
    await renameClient(db, { id, name: ' Acme  Roofing ', by: staffId })
    expect((await setupOf(db, id)).history).toHaveLength(2)
  })
})
