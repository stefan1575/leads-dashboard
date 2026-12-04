// A client's recipients, the Global ones, its domains and its jobs system,
// on the database: each change kept in History, and a jobs key never read back.

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { beforeAll, describe, expect, test } from 'vitest'

import { addClient } from '#/server/clients/clients'
import { openDatabase, schema } from '#/server/db/database'
import {
  addDomain,
  addRecipient,
  clientSetup,
  globalSetup,
  removeDomain,
  removeRecipient,
  saveDomain,
  saveJobs,
  saveRecipient,
  setGlobalOn,
  setJobsKey,
  switchRecipient,
} from '#/server/setup/setup'
import { addStaff } from '#/server/staff/staff'
import type { Domain, Recipient, TypedRecipient } from '#/domain/setup'
import type { Database } from '#/server/db/database'

let migrated: Database
beforeAll(async () => {
  migrated = await openDatabase('memory')
}, 30_000)

/** Two clients and a staff member, on a copy of a migrated database. */
async function withClients(): Promise<{
  db: Database
  acme: number
  bolt: number
  by: number
}> {
  const client = await migrated.$client.clone()
  if (!(client instanceof PGlite)) throw new Error('a copy of PGlite is PGlite')
  const db = drizzle({ client, schema })
  const { staff } = await addStaff(db, {
    email: 'recipients@example.test',
    addedBy: null,
    now: new Date(),
  })
  const ids: Array<number> = []
  for (const name of ['Acme Roofing', 'Bolt Electric']) {
    const added = await addClient(db, { name, addedBy: staff.id })
    if (!added.done) throw new Error(added.problem)
    ids.push(added.id)
  }
  const [acme, bolt] = ids
  if (acme === undefined || bolt === undefined) throw new Error('two clients')
  return { db, acme, bolt, by: staff.id }
}

async function setupOf(db: Database, id: number) {
  const setup = await clientSetup(db, id)
  if (setup === null) throw new Error('no such client')
  return setup
}

const dana: TypedRecipient = {
  name: ' Dana  Fairbrook ',
  channel: 'Email',
  address: 'Dana@Example.test ',
  kinds: ['Texts', 'Missed calls'],
}

const stored = (r: Recipient): Recipient => ({
  name: r.name,
  channel: r.channel,
  address: r.address,
  kinds: r.kinds,
  on: r.on,
})

/** The History of a client, oldest first, as field, item, before and after. */
async function historyOf(db: Database, id: number | null) {
  const history =
    id === null
      ? (await globalSetup(db)).history
      : (await setupOf(db, id)).history
  return history
    .filter((entry) => entry.field !== 'added')
    .reverse()
    .map(({ field, item, before, after, by }) => ({
      field,
      item,
      before,
      after,
      by,
    }))
}

describe("a client's recipients", () => {
  test('are added, edited, switched off and removed, each change in History', async () => {
    const { db, acme, by } = await withClients()
    expect(await addRecipient(db, { clientId: acme, typed: dana, by })).toEqual(
      { done: true },
    )
    const [added] = (await setupOf(db, acme)).recipients
    if (added === undefined) throw new Error('a recipient')
    expect(stored(added)).toEqual({
      name: 'Dana Fairbrook',
      channel: 'Email',
      address: 'dana@example.test',
      kinds: ['Missed calls', 'Texts'],
      on: true,
    })

    expect(
      await saveRecipient(db, {
        clientId: acme,
        recipientId: added.id,
        from: stored(added),
        typed: { ...dana, channel: 'Text', address: '(512) 555-0199' },
        by,
      }),
    ).toEqual({ done: true })
    const [edited] = (await setupOf(db, acme)).recipients
    if (edited === undefined) throw new Error('a recipient')
    expect(edited.address).toBe('+15125550199')

    expect(
      await switchRecipient(db, {
        clientId: acme,
        recipientId: added.id,
        from: stored(edited),
        on: false,
        by,
      }),
    ).toEqual({ done: true })
    const [off] = (await setupOf(db, acme)).recipients
    if (off === undefined) throw new Error('a recipient')
    expect(off.on).toBe(false)

    expect(
      await removeRecipient(db, {
        clientId: acme,
        recipientId: added.id,
        from: stored(off),
        by,
      }),
    ).toEqual({ done: true })
    expect((await setupOf(db, acme)).recipients).toEqual([])

    const by_ = 'recipients@example.test'
    const item = 'Dana Fairbrook (dana@example.test)'
    expect(await historyOf(db, acme)).toEqual([
      {
        field: 'recipientAdded',
        item,
        before: null,
        after:
          'Dana Fairbrook: email to dana@example.test, for missed calls, texts',
        by: by_,
      },
      {
        field: 'recipientChannel',
        item,
        before: 'Email',
        after: 'Text',
        by: by_,
      },
      {
        field: 'recipientAddress',
        item,
        before: 'dana@example.test',
        after: '+15125550199',
        by: by_,
      },
      {
        field: 'recipientOn',
        item: 'Dana Fairbrook (+15125550199)',
        before: true,
        after: false,
        by: by_,
      },
      {
        field: 'recipientRemoved',
        item: 'Dana Fairbrook (+15125550199)',
        before: 'Dana Fairbrook: text to +15125550199, for missed calls, texts',
        after: '',
        by: by_,
      },
    ])
  })

  test.each([
    [{ ...dana, name: ' ' }, 'name'],
    [{ ...dana, address: 'not an address' }, 'email'],
    [{ ...dana, channel: 'Text' as const, address: 'call me' }, 'phone'],
    [{ ...dana, kinds: [] }, 'at least one'],
  ])('one typed wrong is refused: %o', async (typed, why) => {
    const { db, acme, by } = await withClients()
    const saved = await addRecipient(db, { clientId: acme, typed, by })
    expect(saved.done).toBe(false)
    expect(JSON.stringify(saved)).toContain(why)
    expect((await setupOf(db, acme)).recipients).toEqual([])
  })

  test('the same address is on a list once', async () => {
    const { db, acme, bolt, by } = await withClients()
    await addRecipient(db, { clientId: acme, typed: dana, by })
    expect(
      await addRecipient(db, {
        clientId: acme,
        typed: { ...dana, name: 'Someone else' },
        by,
      }),
    ).toMatchObject({ done: false })
    expect(await addRecipient(db, { clientId: bolt, typed: dana, by })).toEqual(
      { done: true },
    )
  })

  test("an edit made after someone else's is refused, and the part they changed is kept", async () => {
    const { db, acme, by } = await withClients()
    await addRecipient(db, { clientId: acme, typed: dana, by })
    const [first] = (await setupOf(db, acme)).recipients
    if (first === undefined) throw new Error('a recipient')
    const from = stored(first)
    await saveRecipient(db, {
      clientId: acme,
      recipientId: first.id,
      from,
      typed: { ...dana, name: 'Dana F.' },
      by,
    })
    // Started from the same version: changes only the kinds, so is saved.
    expect(
      await saveRecipient(db, {
        clientId: acme,
        recipientId: first.id,
        from,
        typed: { ...dana, kinds: ['Texts'] },
        by,
      }),
    ).toEqual({ done: true })
    // Changes the name, which someone changed since: refused.
    expect(
      await saveRecipient(db, {
        clientId: acme,
        recipientId: first.id,
        from,
        typed: { ...dana, name: 'Dana Fair' },
        by,
      }),
    ).toMatchObject({ done: false, now: { name: 'Dana F.' } })
    const [now] = (await setupOf(db, acme)).recipients
    expect(now).toMatchObject({ name: 'Dana F.', kinds: ['Texts'] })
  })

  test("one of another client's can't be edited from this one", async () => {
    const { db, acme, bolt, by } = await withClients()
    await addRecipient(db, { clientId: acme, typed: dana, by })
    const [theirs] = (await setupOf(db, acme)).recipients
    if (theirs === undefined) throw new Error('a recipient')
    expect(
      await removeRecipient(db, {
        clientId: bolt,
        recipientId: theirs.id,
        from: stored(theirs),
        by,
      }),
    ).toMatchObject({ done: false })
    expect((await setupOf(db, acme)).recipients).toHaveLength(1)
  })
})

describe('a Global recipient', () => {
  test('shows on every client, and switched off for one, only that one changes', async () => {
    const { db, acme, bolt, by } = await withClients()
    expect(
      await addRecipient(db, {
        clientId: null,
        typed: { ...dana, name: 'Night desk', address: 'desk@example.test' },
        by,
      }),
    ).toEqual({ done: true })
    const [global] = (await globalSetup(db)).recipients
    if (global === undefined) throw new Error('a Global recipient')
    for (const id of [acme, bolt]) {
      const setup = await setupOf(db, id)
      expect(setup.recipients).toEqual([])
      expect(setup.global).toMatchObject([
        { id: global.id, name: 'Night desk', offHere: false },
      ])
    }

    expect(
      await setGlobalOn(db, {
        clientId: acme,
        recipientId: global.id,
        on: false,
        by,
      }),
    ).toEqual({ done: true })
    expect((await setupOf(db, acme)).global).toMatchObject([{ offHere: true }])
    expect((await setupOf(db, bolt)).global).toMatchObject([{ offHere: false }])
    expect((await globalSetup(db)).recipients).toMatchObject([{ on: true }])

    // In that client's History, and no other's; its adding is in Global's.
    expect(await historyOf(db, acme)).toEqual([
      {
        field: 'globalOn',
        item: 'Night desk (desk@example.test)',
        before: true,
        after: false,
        by: 'recipients@example.test',
      },
    ])
    expect(await historyOf(db, bolt)).toEqual([])
    expect(await historyOf(db, null)).toMatchObject([
      { field: 'recipientAdded', item: 'Night desk (desk@example.test)' },
    ])

    // Switching it off again changes nothing; on again is in History.
    await setGlobalOn(db, {
      clientId: acme,
      recipientId: global.id,
      on: false,
      by,
    })
    await setGlobalOn(db, {
      clientId: acme,
      recipientId: global.id,
      on: true,
      by,
    })
    expect((await historyOf(db, acme)).map((e) => e.after)).toEqual([
      false,
      true,
    ])
  })

  test('removed while switched off for a client is gone from every client', async () => {
    const { db, acme, bolt, by } = await withClients()
    await addRecipient(db, { clientId: null, typed: dana, by })
    const [global] = (await globalSetup(db)).recipients
    if (global === undefined) throw new Error('a Global recipient')
    await setGlobalOn(db, {
      clientId: acme,
      recipientId: global.id,
      on: false,
      by,
    })
    expect(
      await removeRecipient(db, {
        clientId: null,
        recipientId: global.id,
        from: stored(global),
        by,
      }),
    ).toEqual({ done: true })
    expect((await setupOf(db, acme)).global).toEqual([])
    expect((await setupOf(db, bolt)).global).toEqual([])
  })

  test("a client's own recipient can't be switched as a Global one", async () => {
    const { db, acme, by } = await withClients()
    await addRecipient(db, { clientId: acme, typed: dana, by })
    const [own] = (await setupOf(db, acme)).recipients
    if (own === undefined) throw new Error('a recipient')
    expect(
      await setGlobalOn(db, {
        clientId: acme,
        recipientId: own.id,
        on: false,
        by,
      }),
    ).toMatchObject({ done: false })
  })
})

describe("a client's domains", () => {
  const site: Domain = {
    name: 'https://WWW.Acme-Roofing.test/contact',
    role: 'Main site',
    owner: 'The client',
    dns: 'The agency',
    mail: 'Its web host',
  }

  test('are added, edited and removed, each change in History', async () => {
    const { db, acme, by } = await withClients()
    expect(await addDomain(db, { clientId: acme, typed: site, by })).toEqual({
      done: true,
    })
    const [domain] = (await setupOf(db, acme)).domains
    if (domain === undefined) throw new Error('a domain')
    const from: Domain = {
      name: domain.name,
      role: domain.role,
      owner: domain.owner,
      dns: domain.dns,
      mail: domain.mail,
    }
    expect(from.name).toBe('www.acme-roofing.test')
    expect(
      await addDomain(db, {
        clientId: acme,
        typed: { ...site, name: 'www.acme-roofing.test' },
        by,
      }),
    ).toMatchObject({ done: false })
    expect(
      await saveDomain(db, {
        clientId: acme,
        domainId: domain.id,
        from,
        typed: { ...from, role: 'Redirect', dns: 'The client' },
        by,
      }),
    ).toEqual({ done: true })
    expect(
      await removeDomain(db, {
        clientId: acme,
        domainId: domain.id,
        from: { ...from, role: 'Redirect', dns: 'The client' },
        by,
      }),
    ).toEqual({ done: true })
    expect((await setupOf(db, acme)).domains).toEqual([])
    expect(
      (await historyOf(db, acme)).map(({ field, before, after }) => ({
        field,
        before,
        after,
      })),
    ).toEqual([
      {
        field: 'domainAdded',
        before: null,
        after: 'Main site, The client, The agency, Its web host',
      },
      { field: 'domainRole', before: 'Main site', after: 'Redirect' },
      { field: 'domainDns', before: 'The agency', after: 'The client' },
      {
        field: 'domainRemoved',
        before: 'Redirect, The client, The client, Its web host',
        after: '',
      },
    ])
  })

  test('one that is not a domain is refused', async () => {
    const { db, acme, by } = await withClients()
    expect(
      await addDomain(db, {
        clientId: acme,
        typed: { ...site, name: 'not a domain' },
        by,
      }),
    ).toMatchObject({ done: false })
  })
})

describe("a client's jobs system", () => {
  test('is set, and its key set and replaced, each in History', async () => {
    const { db, acme, by } = await withClients()
    expect(
      await saveJobs(db, {
        clientId: acme,
        from: { system: '', access: '' },
        typed: { system: ' FieldDesk ', access: 'With an API key' },
        by,
      }),
    ).toEqual({ done: true })
    expect(
      await setJobsKey(db, { clientId: acme, key: 'first-secret-key', by }),
    ).toEqual({ done: true })
    expect(
      await setJobsKey(db, { clientId: acme, key: 'second-secret-key', by }),
    ).toEqual({ done: true })
    const setup = await setupOf(db, acme)
    expect(setup.jobs).toMatchObject({
      system: 'FieldDesk',
      access: 'With an API key',
    })
    expect(setup.jobs.keySetAt).toBeInstanceOf(Date)
    expect(
      (await historyOf(db, acme)).map(({ field, before, after }) => ({
        field,
        before,
        after,
      })),
    ).toEqual([
      { field: 'jobsSystem', before: '', after: 'FieldDesk' },
      { field: 'jobsAccess', before: '', after: 'With an API key' },
      { field: 'jobsKey', before: '', after: 'A new key (not shown)' },
      {
        field: 'jobsKey',
        before: 'A key (not shown)',
        after: 'A new key (not shown)',
      },
    ])
    // The key is kept, to read the jobs with.
    const [kept] = await db.select().from(schema.jobsSystems)
    expect(kept?.key).toBe('second-secret-key')
  })

  test("its key is never in the page's data", async () => {
    const { db, acme, by } = await withClients()
    await setJobsKey(db, { clientId: acme, key: 'never-sent-key', by })
    const page = JSON.stringify(await setupOf(db, acme))
    expect(page).not.toContain('never-sent-key')
    expect(page).toContain('keySetAt')
  })

  test('an empty key is refused', async () => {
    const { db, acme, by } = await withClients()
    expect(
      await setJobsKey(db, { clientId: acme, key: '  ', by }),
    ).toMatchObject({ done: false })
  })
})
