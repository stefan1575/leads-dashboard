import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { listOf, shownInManyPlaces } from '../../src/domain/setup.ts'
import { addNumber } from '../../src/fakes/call-tracker/control.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { rebuildMessages } from '../../src/server/intake/deliveries.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import {
  ClientRefused,
  changeSetup,
  readSetup,
} from '../../src/server/setup.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const later = new Date('2026-12-01T09:30:00Z')

test('a list typed one entry per line keeps each entry once, trimmed; a number shown in more than one place is flagged', () => {
  expect(listOf('  Website \n\nVan  wrap\nWebsite\r\n')).toEqual([
    'Website',
    'Van wrap',
  ])
  expect(shownInManyPlaces({ shownWhere: [] })).toBe(false)
  expect(shownInManyPlaces({ shownWhere: ['Website'] })).toBe(false)
  expect(shownInManyPlaces({ shownWhere: ['Website', 'Van wrap'] })).toBe(true)
})

test('staff edit a client’s details and its numbers, which come from the call tracker, and History has every change with who, when, before and after', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  const [company, other] = await agency.account.companies()
  if (!company || !other) throw new Error('the account has too few companies')
  // Bought at the call tracker and never called; and one it has switched off.
  const fresh = await addNumber(agency.account.fake, agency.account.apiKey, {
    companyId: company.id,
    number: '+15550100991',
    source: 'Yard signs',
  })
  await addNumber(agency.account.fake, agency.account.apiKey, {
    companyId: company.id,
    number: '+15550100992',
    source: 'Old flyer',
    active: false,
  })
  await readConnection(agency.admin, agency.connectionId, now)
  const staff = await newStaff(agency.id)
  const { data: me } = await staff.db.auth.getUser()
  const client = await addClient(staff.db, now, 'Fernhill Plumbing')
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: company.id },
    client.id,
  )

  const listed = (await agency.account.numbers()).filter(
    (number) => number.companyId === company.id,
  )
  const calledOn = new Set(
    [...(await agency.account.calls()), ...(await agency.account.texts())].map(
      (each) => each.trackingNumber,
    ),
  )
  expect(calledOn.has(fresh.number)).toBe(false)
  const setup = await readSetup(staff.db, client.id)
  expect(
    setup?.numbers.map((number) => [number.number, number.active]).sort(),
  ).toEqual(listed.map((number) => [number.number, number.active]).sort())
  expect(setup?.numbers.find((n) => n.number === fresh.number)).toMatchObject({
    source: 'Yard signs',
    companyName: company.name,
    active: true,
    shownWhere: [],
    ringsTo: '',
  })
  expect(setup?.numbers.at(-1)).toMatchObject({
    number: '+15550100992',
    active: false,
  })

  await changeSetup(
    staff.db,
    client.id,
    {
      details: {
        name: 'Fernhill Plumbing & Drains',
        trade: ' Plumbing ',
        serviceArea: 'Northside and the valley',
        sites: [
          'fernhill.example',
          'fernhill.example',
          ' book.fernhill.example',
        ],
        ownerName: 'Rosa Quill',
      },
      numbers: [
        {
          connectionId: agency.connectionId,
          number: fresh.number,
          shownWhere: ['Yard signs', 'Website footer'],
          ringsTo: '+15550100100',
        },
      ],
    },
    later,
  )
  // Saving the same values again changes nothing, so History gets nothing.
  await changeSetup(
    staff.db,
    client.id,
    { details: { trade: 'Plumbing', active: true } },
    later,
  )

  const changed = await readSetup(staff.db, client.id)
  expect(changed?.details).toEqual({
    name: 'Fernhill Plumbing & Drains',
    active: true,
    trade: 'Plumbing',
    serviceArea: 'Northside and the valley',
    sites: ['fernhill.example', 'book.fernhill.example'],
    ownerName: 'Rosa Quill',
  })
  const number = changed?.numbers.find((n) => n.number === fresh.number)
  expect(number).toMatchObject({
    shownWhere: ['Yard signs', 'Website footer'],
    ringsTo: '+15550100100',
  })
  expect(number && shownInManyPlaces(number)).toBe(true)

  const by = me.user?.email
  const at = later.toISOString()
  expect(
    changed?.history.map(({ at, byEmail, field, number, before, after }) => ({
      at,
      byEmail,
      field,
      number,
      before,
      after,
    })),
  ).toEqual(
    expect.arrayContaining([
      {
        at,
        byEmail: by,
        field: 'name',
        number: null,
        before: 'Fernhill Plumbing',
        after: 'Fernhill Plumbing & Drains',
      },
      {
        at,
        byEmail: by,
        field: 'trade',
        number: null,
        before: '',
        after: 'Plumbing',
      },
      {
        at,
        byEmail: by,
        field: 'service_area',
        number: null,
        before: '',
        after: 'Northside and the valley',
      },
      {
        at,
        byEmail: by,
        field: 'sites',
        number: null,
        before: [],
        after: ['fernhill.example', 'book.fernhill.example'],
      },
      {
        at,
        byEmail: by,
        field: 'owner_name',
        number: null,
        before: '',
        after: 'Rosa Quill',
      },
      {
        at,
        byEmail: by,
        field: 'shown_where',
        number: fresh.number,
        before: [],
        after: ['Yard signs', 'Website footer'],
      },
      {
        at,
        byEmail: by,
        field: 'rings_to',
        number: fresh.number,
        before: '',
        after: '+15550100100',
      },
      {
        at: now.toISOString(),
        byEmail: by,
        field: 'name',
        number: null,
        before: null,
        after: 'Fernhill Plumbing',
      },
    ]),
  )
  expect(changed?.history).toHaveLength(8)
  expect(changed?.history.at(-1)?.before).toBeNull()

  // What staff typed about a number outlasts a rebuild of what is derived from the call tracker.
  await rebuildMessages(agency.admin, agency.id)
  expect(
    (await readSetup(staff.db, client.id))?.numbers.find(
      (n) => n.number === fresh.number,
    ),
  ).toMatchObject({ ringsTo: '+15550100100' })

  // A number of a company that isn't the client's can't be set up on it, nor can a made-up one.
  const theirs = (await agency.account.numbers()).find(
    (n) => n.companyId === other.id,
  )
  if (!theirs) throw new Error('the other company has no numbers')
  for (const notOurs of [theirs.number, '+15550100999'])
    await expect(
      changeSetup(
        staff.db,
        client.id,
        {
          numbers: [
            {
              connectionId: agency.connectionId,
              number: notOurs,
              ringsTo: 'x',
            },
          ],
        },
        later,
      ),
    ).rejects.toThrow(ClientRefused)

  // Another agency's staff can neither read nor change the client's setup.
  const outsider = await newStaff((await newAgency(onTestFinished)).id)
  expect(await readSetup(outsider.db, client.id)).toBeNull()
  await expect(
    changeSetup(outsider.db, client.id, { details: { trade: 'x' } }, later),
  ).rejects.toThrow(ClientRefused)
  expect((await readSetup(staff.db, client.id))?.history).toHaveLength(8)
})

test('no code path but change_client_setup writes a client’s setup or its history, and the numbers are the call tracker’s alone', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await readConnection(agency.admin, agency.connectionId, now)
  const staff = await newStaff(agency.id)
  const [company] = await agency.account.companies()
  if (!company) throw new Error('the account has no companies')
  const client = await addClient(staff.db, now, 'Larchmont Glass')
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: company.id },
    client.id,
  )
  const setup = await readSetup(staff.db, client.id)
  const number = setup?.numbers[0]?.number
  if (!number) throw new Error('the client has no numbers')
  const typed = {
    agency_id: agency.id,
    connection_id: agency.connectionId,
    number,
    rings_to: '+15550100100',
  }
  const history = {
    agency_id: agency.id,
    client_id: client.id,
    at: now.toISOString(),
    by_user_id: client.id,
    by_email: 'someone@test.local',
    field: 'trade',
    after: 'Glass',
  }

  // Neither staff nor the secret key may write the tables but through the one function.
  for (const db of [staff.db, agency.admin]) {
    const tries = [
      db.from('clients').insert({ agency_id: agency.id, name: 'Sideways Co' }),
      db.from('clients').update({ trade: 'Glass' }).eq('id', client.id),
      db.from('clients').delete().eq('id', client.id),
      db.from('number_setups').insert(typed),
      db.from('number_setups').update({ rings_to: 'x' }).eq('number', number),
      db.from('number_setups').delete().eq('number', number),
      db.from('setup_changes').insert(history),
      db
        .from('setup_changes')
        .update({ after: 'x' })
        .eq('client_id', client.id),
      db.from('setup_changes').delete().eq('client_id', client.id),
    ]
    for (const attempt of await Promise.all(tries))
      expect(attempt.error?.code).toBe('42501')
  }
  // The secret key may not call the function either: it records who made each change, and the key is nobody.
  const asKey = await agency.admin.rpc('change_client_setup', {
    client_id: client.id,
    changes: { trade: 'Glass' },
    at: now.toISOString(),
  })
  expect(asKey.error?.code).toBe('42501')

  // Staff can't add a number to the client, or take one away: the numbers are only what the call tracker lists.
  const added = await staff.db.from('tracking_numbers').insert({
    agency_id: agency.id,
    connection_id: agency.connectionId,
    number: '+15550100777',
    tracker_id: 'tn_made_up',
    company_id: company.id,
    source: 'Typed in',
    delivery_id: 1,
  })
  expect(added.error).not.toBeNull()
  const removed = await staff.db
    .from('tracking_numbers')
    .delete()
    .eq('number', number)
    .select('number')
  expect(removed.data ?? []).toEqual([])
  expect((await readSetup(staff.db, client.id))?.numbers).toEqual(setup.numbers)
  expect((await readSetup(staff.db, client.id))?.details.trade).toBe('')
  expect((await readSetup(staff.db, client.id))?.history).toHaveLength(1)

  // And in the code: only src/server/setup.ts calls the function.
  const sources = (dir: string): string[] =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts') || name.endsWith('.tsx'))
      .map((name) => `${dir}/${name.replaceAll('\\', '/')}`)
  const callers = [...sources('src'), ...sources('scripts')].filter((file) =>
    readFileSync(file, 'utf8').includes('change_client_setup'),
  )
  expect(callers.filter((file) => !file.endsWith('database.types.ts'))).toEqual(
    ['src/server/setup.ts'],
  )
})
