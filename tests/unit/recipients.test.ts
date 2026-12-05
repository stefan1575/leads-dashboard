// Who gets a client's messages, its domains and its jobs system, on its Setup; and Global recipients.
import { expect, test } from 'vitest'
import {
  changeLabel,
  changedRecipient,
  domainName,
  recipientAddress,
  shownValue,
} from '../../src/domain/setup.ts'
import type { Recipient, SetupChange } from '../../src/domain/setup.ts'
import { addClient } from '../../src/server/clients.ts'
import {
  ClientRefused,
  changeGlobalRecipients,
  changeSetup,
  readGlobalSetup,
  readSetup,
} from '../../src/server/setup.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const later = new Date('2026-12-01T09:30:00Z')

/** What a change says, without its id or time. */
const said = ({ field, about, before, after }: SetupChange) => ({
  field,
  about,
  before,
  after,
})

test('a recipient’s address and a domain are kept in one form each, and an edit sends only what changed', () => {
  expect(recipientAddress('email', ' Dana.Pine@Example.TEST ')).toBe(
    'dana.pine@example.test',
  )
  expect(recipientAddress('email', 'dana at example')).toBeNull()
  expect(recipientAddress('text', '(555) 010-0123')).toBe('+15550100123')
  expect(recipientAddress('text', '+44 20 7946 0000')).toBe('+442079460000')
  expect(recipientAddress('text', '12')).toBeNull()
  expect(domainName(' https://Fernhill.Example/contact ')).toBe(
    'fernhill.example',
  )
  expect(domainName('fernhill')).toBeNull()

  const saved: Recipient = {
    id: 'r',
    name: 'Dana Pine',
    reachBy: 'email',
    address: 'dana@example.test',
    kinds: ['call', 'text'],
    enabled: true,
  }
  expect(
    changedRecipient(saved, { ...saved, address: ' DANA@example.test' }),
  ).toEqual({})
  expect(
    changedRecipient(saved, {
      ...saved,
      address: '555 010 0123',
      reachBy: 'text',
      kinds: ['text', 'missed_call'],
    }),
  ).toEqual({
    reachBy: 'text',
    address: '555 010 0123',
    kinds: ['missed_call', 'text'],
  })

  expect(
    changeLabel({
      field: 'recipient_address',
      number: null,
      about: 'Dana Pine',
    }),
  ).toBe('Recipient Dana Pine: Address')
  expect(
    changeLabel({
      field: 'global_recipient_enabled',
      number: null,
      about: 'Front desk',
    }),
  ).toBe('Global recipient Front desk: On for this client')
  expect(shownValue('global_recipient_enabled', false)).toBe('Off')
  expect(shownValue('recipient_kinds', ['call', 'missed_call'])).toBe(
    'Answered calls, Missed calls',
  )
  expect(shownValue('jobs_key', 'replaced')).toBe('Replaced (hidden)')
  expect(
    shownValue('domain', {
      name: 'fernhill.example',
      role: 'landing_page',
      owner: 'Client',
      dns: '',
      mail: 'Made-up Mail Co',
    }),
  ).toBe(
    'fernhill.example (Landing page; owned by Client; mail at Made-up Mail Co)',
  )
})

test('staff add, edit, switch off and remove a client’s recipients, and History has each change', async () => {
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, now, 'Fernhill Plumbing')

  await changeSetup(
    staff.db,
    client.id,
    {
      recipients: [
        {
          add: {
            name: ' Dana  Pine ',
            reachBy: 'email',
            address: 'Dana@Fernhill.Example',
            kinds: ['text', 'call'],
            enabled: true,
          },
        },
        {
          add: {
            name: 'Office phone',
            reachBy: 'text',
            address: '555-010-0144',
            kinds: ['missed_call'],
            enabled: true,
          },
        },
      ],
    },
    later,
  )
  const added = await readSetup(staff.db, client.id)
  expect(added?.recipients).toMatchObject([
    {
      name: 'Dana Pine',
      reachBy: 'email',
      address: 'dana@fernhill.example',
      kinds: ['call', 'text'],
      enabled: true,
    },
    {
      name: 'Office phone',
      reachBy: 'text',
      address: '+15550100144',
      kinds: ['missed_call'],
      enabled: true,
    },
  ])
  const [dana, office] = added?.recipients ?? []
  if (!dana || !office) throw new Error('the recipients were not added')

  // The same address by the same way twice is refused, as is an address that isn't one.
  for (const add of [
    { ...dana, address: 'DANA@fernhill.example' },
    { ...dana, name: 'Dana', address: 'not an address' },
    { ...dana, name: 'Dana', reachBy: 'text' as const, address: '12' },
    { ...dana, name: 'Dana', address: 'dana2@fernhill.example', kinds: [] },
  ])
    await expect(
      changeSetup(staff.db, client.id, { recipients: [{ add }] }, later),
    ).rejects.toThrow(ClientRefused)

  await changeSetup(
    staff.db,
    client.id,
    {
      recipients: [
        {
          id: dana.id,
          change: { reachBy: 'text', address: '5550100155', kinds: ['call'] },
        },
        { id: office.id, change: { enabled: false } },
      ],
    },
    later,
  )
  const edited = await readSetup(staff.db, client.id)
  expect(edited?.recipients).toEqual([
    { ...dana, reachBy: 'text', address: '+15550100155', kinds: ['call'] },
    { ...office, enabled: false },
  ])

  await changeSetup(
    staff.db,
    client.id,
    { recipients: [{ remove: office.id }] },
    later,
  )
  const removed = await readSetup(staff.db, client.id)
  expect(removed?.recipients.map((r) => r.name)).toEqual(['Dana Pine'])
  // A recipient already removed can't be changed.
  await expect(
    changeSetup(
      staff.db,
      client.id,
      { recipients: [{ id: office.id, change: { enabled: true } }] },
      later,
    ),
  ).rejects.toThrow(ClientRefused)

  expect(removed?.history.map(said)).toEqual(
    expect.arrayContaining([
      {
        field: 'recipient',
        about: null,
        before: null,
        after: 'Dana Pine, email dana@fernhill.example',
      },
      {
        field: 'recipient',
        about: null,
        before: null,
        after: 'Office phone, text +15550100144',
      },
      {
        field: 'recipient_channel',
        about: 'Dana Pine',
        before: 'email',
        after: 'text',
      },
      {
        field: 'recipient_address',
        about: 'Dana Pine',
        before: 'dana@fernhill.example',
        after: '+15550100155',
      },
      {
        field: 'recipient_kinds',
        about: 'Dana Pine',
        before: ['call', 'text'],
        after: ['call'],
      },
      {
        field: 'recipient_enabled',
        about: 'Office phone',
        before: true,
        after: false,
      },
      {
        field: 'recipient',
        about: null,
        before: 'Office phone, text +15550100144',
        after: null,
      },
    ]),
  )
  // The client being added, then the seven above.
  expect(removed?.history).toHaveLength(8)
})

test('a Global recipient shows on every client as from Global, and switching it off for one client leaves the others', async () => {
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const fernhill = await addClient(staff.db, now, 'Fernhill Plumbing')
  const larch = await addClient(staff.db, now, 'Larchmont Glass')

  await changeGlobalRecipients(
    staff.db,
    [
      {
        add: {
          name: 'Front desk',
          reachBy: 'email',
          address: 'desk@agency.example',
          kinds: ['call', 'missed_call', 'text'],
          enabled: true,
        },
      },
    ],
    later,
  )
  const global = await readGlobalSetup(staff.db)
  const [desk] = global.recipients
  if (!desk) throw new Error('the Global recipient was not added')
  expect(global.history.map(said)).toEqual([
    {
      field: 'recipient',
      about: null,
      before: null,
      after: 'Front desk, email desk@agency.example',
    },
  ])
  // A Global recipient is not a client's own.
  for (const client of [fernhill, larch]) {
    const setup = await readSetup(staff.db, client.id)
    expect(setup?.recipients).toEqual([])
    expect(setup?.globalRecipients).toEqual([{ ...desk, onForClient: true }])
  }

  await changeSetup(
    staff.db,
    fernhill.id,
    { globalRecipients: [{ recipientId: desk.id, onForClient: false }] },
    later,
  )
  const off = await readSetup(staff.db, fernhill.id)
  expect(off?.globalRecipients).toEqual([{ ...desk, onForClient: false }])
  expect(off?.history.map(said)[0]).toEqual({
    field: 'global_recipient_enabled',
    about: 'Front desk',
    before: true,
    after: false,
  })
  const others = await readSetup(staff.db, larch.id)
  expect(others?.globalRecipients).toEqual([{ ...desk, onForClient: true }])
  expect(others?.history).toHaveLength(1)
  expect((await readGlobalSetup(staff.db)).recipients).toEqual([desk])
  // A client's change is in its own History, not Global's.
  expect((await readGlobalSetup(staff.db)).history).toHaveLength(1)

  // A Global recipient can't be changed as if it were a client's own, nor a client's own switched as Global.
  await expect(
    changeSetup(
      staff.db,
      fernhill.id,
      { recipients: [{ remove: desk.id }] },
      later,
    ),
  ).rejects.toThrow(ClientRefused)
  await changeSetup(
    staff.db,
    fernhill.id,
    {
      recipients: [
        {
          add: {
            name: 'Dana Pine',
            reachBy: 'email',
            address: 'dana@fernhill.example',
            kinds: ['call'],
            enabled: true,
          },
        },
      ],
    },
    later,
  )
  const own = (await readSetup(staff.db, fernhill.id))?.recipients[0]
  if (!own) throw new Error('the recipient was not added')
  await expect(
    changeSetup(
      staff.db,
      larch.id,
      { globalRecipients: [{ recipientId: own.id, onForClient: false }] },
      later,
    ),
  ).rejects.toThrow(ClientRefused)

  // Another agency sees none of it.
  const outsider = await newStaff((await newAgencyWithoutFake()).id)
  expect(await readGlobalSetup(outsider.db)).toEqual({
    recipients: [],
    history: [],
  })
  await expect(
    changeGlobalRecipients(outsider.db, [{ remove: desk.id }], later),
  ).rejects.toThrow(ClientRefused)
})

test('staff add, edit and remove a client’s domains and set its jobs system; a saved key never comes back', async () => {
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, now, 'Fernhill Plumbing')
  const other = await addClient(staff.db, now, 'Larchmont Glass')
  const key = 'jobs-key-7f3c9a1e-made-up'
  const replacement = 'jobs-key-b81d40c2-made-up'

  await changeSetup(
    staff.db,
    client.id,
    {
      domains: [
        {
          add: {
            name: 'https://Fernhill.Example/',
            role: 'website',
            owner: 'Client',
            dns: 'Agency',
            mail: 'Made-up Mail Co',
          },
        },
      ],
      jobs: { system: 'Made-up Jobs', access: 'api', key },
    },
    later,
  )
  const setup = await readSetup(staff.db, client.id)
  const [domain] = setup?.domains ?? []
  expect(domain).toMatchObject({
    name: 'fernhill.example',
    role: 'website',
    owner: 'Client',
    dns: 'Agency',
    mail: 'Made-up Mail Co',
  })
  if (!domain) throw new Error('the domain was not added')
  expect(setup?.jobs).toEqual({
    system: 'Made-up Jobs',
    access: 'api',
    hasKey: true,
  })

  // A domain is one client's.
  await expect(
    changeSetup(
      staff.db,
      other.id,
      {
        domains: [
          {
            add: {
              name: 'fernhill.example',
              role: 'redirect',
              owner: '',
              dns: '',
              mail: '',
            },
          },
        ],
      },
      later,
    ),
  ).rejects.toThrow(ClientRefused)

  await changeSetup(
    staff.db,
    client.id,
    {
      domains: [{ id: domain.id, change: { role: 'landing_page', dns: '' } }],
      jobs: { key: replacement },
    },
    later,
  )
  const edited = await readSetup(staff.db, client.id)
  expect(edited?.domains).toEqual([
    { ...domain, role: 'landing_page', dns: '' },
  ])
  await changeSetup(
    staff.db,
    client.id,
    { domains: [{ remove: domain.id }] },
    later,
  )
  const removed = await readSetup(staff.db, client.id)
  expect(removed?.domains).toEqual([])

  expect(removed?.history.map(said)).toEqual(
    expect.arrayContaining([
      {
        field: 'domain',
        about: null,
        before: null,
        after: {
          name: 'fernhill.example',
          role: 'website',
          owner: 'Client',
          dns: 'Agency',
          mail: 'Made-up Mail Co',
        },
      },
      { field: 'jobs_system', about: null, before: '', after: 'Made-up Jobs' },
      { field: 'jobs_access', about: null, before: '', after: 'api' },
      { field: 'jobs_key', about: null, before: null, after: 'set' },
      {
        field: 'domain_role',
        about: 'fernhill.example',
        before: 'website',
        after: 'landing_page',
      },
      {
        field: 'domain_dns',
        about: 'fernhill.example',
        before: 'Agency',
        after: '',
      },
      { field: 'jobs_key', about: null, before: 'set', after: 'replaced' },
      {
        field: 'domain',
        about: null,
        before: {
          name: 'fernhill.example',
          role: 'landing_page',
          owner: 'Client',
          dns: '',
          mail: 'Made-up Mail Co',
        },
        after: null,
      },
    ]),
  )

  // The key is in none of what the page reads, nor can staff read it from the database.
  const read = JSON.stringify(removed)
  expect(read).not.toContain(key)
  expect(read).not.toContain(replacement)
  const keys = await staff.db.from('jobs_keys').select('key')
  expect(keys.data ?? []).toEqual([])
  const stored = await agency.admin
    .from('jobs_keys')
    .select('key')
    .eq('client_id', client.id)
    .single()
  expect(stored.data?.key).toBe(replacement)
})

test('no code path but the setup’s writers writes recipients, domains or a jobs key', async () => {
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, now, 'Fernhill Plumbing')
  await changeGlobalRecipients(
    staff.db,
    [
      {
        add: {
          name: 'Front desk',
          reachBy: 'email',
          address: 'desk@agency.example',
          kinds: ['call'],
          enabled: true,
        },
      },
    ],
    later,
  )
  const [desk] = (await readGlobalSetup(staff.db)).recipients
  if (!desk) throw new Error('the Global recipient was not added')
  const recipient = {
    agency_id: agency.id,
    client_id: client.id,
    name: 'Sideways',
    channel: 'email',
    address: 'sideways@example.test',
    kinds: ['call'],
  }
  for (const db of [staff.db, agency.admin]) {
    const tries = [
      db.from('recipients').insert(recipient),
      db.from('recipients').update({ enabled: false }).eq('id', desk.id),
      db.from('recipients').delete().eq('id', desk.id),
      db.from('global_recipient_offs').insert({
        recipient_id: desk.id,
        client_id: client.id,
        agency_id: agency.id,
      }),
      db.from('domains').insert({
        agency_id: agency.id,
        client_id: client.id,
        name: 'sideways.example',
        role: 'website',
      }),
      db.from('jobs_keys').insert({
        client_id: client.id,
        agency_id: agency.id,
        key: 'x',
      }),
    ]
    for (const attempt of await Promise.all(tries))
      expect(attempt.error?.code).toBe('42501')
  }
  // The secret key may not call the Global writer: it records who made each change, and the key is nobody.
  const asKey = await agency.admin.rpc('change_global_recipients', {
    changes: { recipients: [] },
    at: now.toISOString(),
  })
  expect(asKey.error?.code).toBe('42501')
  expect((await readGlobalSetup(staff.db)).recipients).toEqual([desk])
})
