import { expect, test } from 'vitest'
import {
  addCall,
  forgetCall,
  setBreaks,
} from '../../src/fakes/call-tracker/control.ts'
import { sign } from '../../src/fakes/call-tracker/signature.ts'
import type { Call } from '../../src/fakes/call-tracker/types.ts'
import { signatureHeader } from '../../src/fakes/call-tracker/types.ts'
import type { Db } from '../../src/lib/db.ts'
import { fromBytea } from '../../src/server/db.ts'
import { rebuildMessages } from '../../src/server/intake/deliveries.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import {
  newAgency,
  newAppWebhook,
  newStaff,
  webhookPath,
} from '../support/agencies.ts'
import type { TestAgency } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const later = new Date('2026-11-30T13:00:00Z')

async function messagesOf(db: Db, agencyId: string) {
  const { data, error } = await db
    .from('messages')
    .select()
    .eq('agency_id', agencyId)
    .order('kind')
    .order('tracker_id')
  if (error) throw new Error(error.message)
  return data
}

async function deliveriesOf(db: Db, agencyId: string) {
  const { data, error } = await db
    .from('deliveries')
    .select()
    .eq('agency_id', agencyId)
    .order('id')
  if (error) throw new Error(error.message)
  return data
}

async function messageOfCall(agency: TestAgency, callId: string) {
  return (await messagesOf(agency.admin, agency.id)).filter(
    (m) => m.kind === 'call' && m.tracker_id === callId,
  )
}

/** A finished call on the account's first number, added at `now`; its webhook is sent before this returns. */
async function finishedCall(agency: TestAgency) {
  const [number] = await agency.account.numbers()
  if (!number) throw new Error('the account has no numbers')
  return addCall(agency.account.fake, agency.account.apiKey, {
    trackingNumber: number.number,
    customerNumber: '+15125550142',
    customerName: 'Casey Testwood',
    direction: 'inbound',
    status: 'answered',
    startedAt: now.toISOString(),
    durationSeconds: 75,
  })
}

/** Sends the app a webhook for a call, signed with the connection's secret, as the call tracker would. */
async function sendWebhook(app: string, agency: TestAgency, call: Call) {
  const body = JSON.stringify({ event: 'call.completed', call })
  return fetch(app + webhookPath(agency.connectionId), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [signatureHeader]: sign(agency.account.webhookSecret, body),
    },
    body,
  })
}

test('after a read, every call and text the call tracker lists is one Message, and every answer and recording is kept byte for byte', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await readConnection(agency.admin, agency.connectionId, now)

  const calls = await agency.account.calls()
  const texts = await agency.account.texts()
  const messages = await messagesOf(agency.admin, agency.id)
  expect(
    messages
      .filter((m) => m.kind === 'call')
      .map((m) => [m.tracker_id, m.customer_number, m.status])
      .sort(),
  ).toEqual(calls.map((c) => [c.id, c.customerNumber, c.status]).sort())
  expect(
    messages
      .filter((m) => m.kind === 'text')
      .map((m) => [m.tracker_id, m.body])
      .sort(),
  ).toEqual(texts.map((t) => [t.id, t.body]).sort())

  const deliveries = await deliveriesOf(agency.admin, agency.id)
  expect(deliveries.every((d) => d.accepted)).toBe(true)
  const one = (kind: string) => {
    const found = deliveries.find((d) => d.kind === kind)
    if (!found) throw new Error(`no ${kind} delivery`)
    return found
  }
  for (const kind of ['companies', 'numbers', 'calls', 'texts'])
    expect(Buffer.from(fromBytea(one(kind).body)).toString('utf8'), kind).toBe(
      await (await agency.account.get(`/v1/${kind}`)).text(),
    )

  const recorded = calls.filter((c) => c.recordingUrl !== null)
  const recordings = deliveries.filter((d) => d.kind === 'recording')
  expect(recordings.map((d) => d.about).sort()).toEqual(
    recorded.map((c) => c.id).sort(),
  )
  const recording = recordings[0]
  const call = recorded.find((c) => c.id === recording?.about)
  if (!recording || !call?.recordingUrl) throw new Error('no recording')
  const audio = await agency.account.get(new URL(call.recordingUrl).pathname)
  expect(Buffer.from(fromBytea(recording.body))).toEqual(
    Buffer.from(await audio.arrayBuffer()),
  )
})

test('a webhook is kept exactly as sent, and its call becomes a Message in the agency it came to', async ({
  onTestFinished,
}) => {
  const app = await newAppWebhook(onTestFinished, now)
  const agency = await newAgency(onTestFinished, { app, now })
  const added = await finishedCall(agency)

  expect(added.webhook).toEqual({ sent: true, status: 200 })
  const [delivery] = (await deliveriesOf(agency.admin, agency.id)).filter(
    (d) => d.channel === 'webhook',
  )
  expect(delivery).toMatchObject({
    accepted: true,
    kind: 'call.completed',
    received_at: '2026-11-30T12:00:00+00:00',
  })
  expect(Buffer.from(fromBytea(delivery?.body ?? '\\x')).toString()).toBe(
    JSON.stringify({ event: 'call.completed', call: added.call }),
  )
  expect(await messageOfCall(agency, added.call.id)).toMatchObject([
    {
      customer_name: 'Casey Testwood',
      from_channel: 'webhook',
      delivery_id: delivery?.id,
    },
  ])
})

test('a call sent by webhook and then read from the API is one Message, shown as the API describes it', async ({
  onTestFinished,
}) => {
  const app = await newAppWebhook(onTestFinished, now)
  // The fake sends this agency no webhooks, so the only one is the test's, which differs from the API.
  const webhookFirst = await newAgency(onTestFinished, { now })
  const added = await finishedCall(webhookFirst)
  const differs = { ...added.call, customerName: 'Name Only The Webhook Has' }
  expect((await sendWebhook(app, webhookFirst, differs)).status).toBe(200)
  expect(await messageOfCall(webhookFirst, added.call.id)).toMatchObject([
    { customer_name: 'Name Only The Webhook Has', from_channel: 'webhook' },
  ])
  await readConnection(webhookFirst.admin, webhookFirst.connectionId, later)
  expect(await messageOfCall(webhookFirst, added.call.id)).toMatchObject([
    { customer_name: 'Casey Testwood', from_channel: 'api' },
  ])
})

test('a call read from the API and then sent by webhook is one Message, still shown as the API describes it', async ({
  onTestFinished,
}) => {
  const app = await newAppWebhook(onTestFinished, now)
  const apiFirst = await newAgency(onTestFinished, { app, now })
  await readConnection(apiFirst.admin, apiFirst.connectionId, now)
  const [listed] = await apiFirst.account.calls()
  if (!listed) throw new Error('the account has no calls')
  const late = { ...listed, durationSeconds: listed.durationSeconds + 99 }
  expect((await sendWebhook(app, apiFirst, late)).status).toBe(200)
  expect(await messageOfCall(apiFirst, listed.id)).toMatchObject([
    {
      customer_name: listed.customerName,
      duration_seconds: listed.durationSeconds,
      from_channel: 'api',
    },
  ])
})

test('the database refuses to change or delete a stored delivery', async ({
  onTestFinished,
}) => {
  const app = await newAppWebhook(onTestFinished, now)
  const agency = await newAgency(onTestFinished, { app, now })
  await finishedCall(agency)
  const before = await deliveriesOf(agency.admin, agency.id)
  const [first] = before
  if (!first) throw new Error('nothing was stored')

  const updated = await agency.admin
    .from('deliveries')
    .update({ accepted: false, refused_because: 'changed' })
    .eq('id', first.id)
  const deleted = await agency.admin
    .from('deliveries')
    .delete()
    .eq('id', first.id)
  const deletedAll = await agency.admin
    .from('deliveries')
    .delete()
    .eq('agency_id', agency.id)

  expect(updated.error?.message).toMatch(/kept exactly as received/)
  expect(deleted.error?.message).toMatch(/kept exactly as received/)
  expect(deletedAll.error?.message).toMatch(/kept exactly as received/)
  expect(await deliveriesOf(agency.admin, agency.id)).toEqual(before)
})

test('a webhook with a wrong signature is kept as refused and makes no Message', async ({
  onTestFinished,
}) => {
  const app = await newAppWebhook(onTestFinished, now)
  const agency = await newAgency(onTestFinished, { app, now })
  await setBreaks(agency.account.fake, agency.account.apiKey, {
    wrongSecret: true,
  })
  const added = await finishedCall(agency)

  expect(added.webhook).toEqual({ sent: true, status: 401 })
  expect(await deliveriesOf(agency.admin, agency.id)).toMatchObject([
    {
      channel: 'webhook',
      accepted: false,
      refused_because: 'wrong signature',
    },
  ])
  const [kept] = await deliveriesOf(agency.admin, agency.id)
  expect(Buffer.from(fromBytea(kept?.body ?? '\\x')).toString()).toBe(
    JSON.stringify({ event: 'call.completed', call: added.call }),
  )
  expect(await messagesOf(agency.admin, agency.id)).toEqual([])
})

test('when the call tracker no longer lists a call the app has, the app still has it, even after rebuilding its Messages', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await readConnection(agency.admin, agency.connectionId, now)
  const [call] = await agency.account.calls()
  if (!call) throw new Error('the account has no calls')
  await forgetCall(agency.account.fake, agency.account.apiKey, call.id)
  expect((await agency.account.calls()).map((c) => c.id)).not.toContain(call.id)
  const held = await messagesOf(agency.admin, agency.id)

  await readConnection(agency.admin, agency.connectionId, later)
  expect(await messageOfCall(agency, call.id)).toHaveLength(1)
  await rebuildMessages(agency.admin, agency.id)
  const rebuilt = await messagesOf(agency.admin, agency.id)
  expect(await messageOfCall(agency, call.id)).toHaveLength(1)
  // Ids are new on a rebuild, and a call read again comes from the newer read.
  const withoutIds = (rows: typeof held) =>
    rows.map((row) => ({ ...row, id: null, delivery_id: null }))
  expect(withoutIds(rebuilt)).toEqual(withoutIds(held))
})

test("a webhook lands in the agency whose connection it came to, and another agency's staff can't read it", async ({
  onTestFinished,
}) => {
  const app = await newAppWebhook(onTestFinished, now)
  const one = await newAgency(onTestFinished, { app, now, seed: 'shared' })
  const other = await newAgency(onTestFinished, { app, now, seed: 'shared' })
  const oneStaff = await newStaff(one.id)
  const otherStaff = await newStaff(other.id)
  const added = await finishedCall(one)

  const [delivery] = await deliveriesOf(one.admin, one.id)
  expect(delivery).toMatchObject({
    agency_id: one.id,
    connection_id: one.connectionId,
  })
  expect(await deliveriesOf(other.admin, other.id)).toEqual([])

  const seenByOne = await oneStaff.db.from('deliveries').select('id')
  const seenByOther = await otherStaff.db.from('deliveries').select('id')
  expect(seenByOne.data).toEqual([{ id: delivery?.id }])
  expect(seenByOther.data).toEqual([])
  const messagesByOne = await oneStaff.db.from('messages').select('tracker_id')
  const messagesByOther = await otherStaff.db.from('messages').select('id')
  expect(messagesByOne.data).toEqual([{ tracker_id: added.call.id }])
  expect(messagesByOther.data).toEqual([])
  const connections = await oneStaff.db
    .from('call_tracker_connections')
    .select('id')
  expect(connections.data).toEqual([])
})

test('every table has row level security on', async ({ onTestFinished }) => {
  const agency = await newAgency(onTestFinished, { now })
  const { data, error } = await agency.admin.rpc(
    'tables_without_row_level_security',
  )
  expect(error).toBeNull()
  expect(data).toEqual([])
})
