import { expect, test } from 'vitest'
import { addCall, setBreaks } from '../../src/fakes/call-tracker/control.ts'
import type { Breaks } from '../../src/fakes/call-tracker/types.ts'
import { chain, masked, webhookFindings } from '../../src/domain/health.ts'
import type { HealthPart, HealthStatus } from '../../src/domain/health.ts'
import { checkConnection } from '../../src/server/intake/health.ts'
import {
  newAgency,
  newAgencyWithoutFake,
  newAppWebhook,
  newStaff,
} from '../support/agencies.ts'
import type { OnFinished } from '../support/fake-call-tracker.ts'
import type { TestAgency } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const minutes = (count: number): Date =>
  new Date(now.getTime() + count * 60 * 1000)

type Statuses = Record<HealthPart, HealthStatus>

const allOk: Statuses = {
  reach: 'ok',
  api_key: 'ok',
  rate_limit: 'ok',
  scheduled_read: 'ok',
  recordings: 'ok',
  webhook: 'ok',
  refused: 'ok',
}

/** Each part's status as the agency's staff read it on Health. */
async function statuses(agency: { id: string }) {
  const staff = await newStaff(agency.id)
  const { data, error } = await staff.db
    .from('health')
    .select('part, status, message, failing_since')
    .order('part')
  if (error) throw new Error(error.message)
  return {
    statuses: Object.fromEntries(data.map((row) => [row.part, row.status])),
    rows: data,
  }
}

async function changesOf(agency: { id: string }, part: HealthPart) {
  const staff = await newStaff(agency.id)
  const { data, error } = await staff.db
    .from('health_changes')
    .select('at, from_status, to_status, message')
    .eq('part', part)
    .order('id')
  if (error) throw new Error(error.message)
  return data.map((change) => ({
    at: new Date(change.at).toISOString(),
    from: change.from_status,
    to: change.to_status,
  }))
}

/** An agency whose call tracker sends its webhooks to the app, with one finished call that came by webhook. */
async function healthyAgency(onFinished: OnFinished): Promise<TestAgency> {
  const app = await newAppWebhook(onFinished, now)
  const agency = await newAgency(onFinished, { app, now })
  await finishedCall(agency, minutes(1))
  return agency
}

/** An answered call on the account's first number, started at `at`; its webhook is sent before this returns. */
async function finishedCall(agency: TestAgency, at: Date) {
  const [number] = await agency.account.numbers()
  if (!number) throw new Error('the account has no numbers')
  return addCall(agency.account.fake, agency.account.apiKey, {
    trackingNumber: number.number,
    customerNumber: '+15125550142',
    customerName: 'Casey Testwood',
    direction: 'inbound',
    status: 'answered',
    startedAt: at.toISOString(),
    durationSeconds: 60,
  })
}

async function throwSwitch(agency: TestAgency, breaks: Partial<Breaks>) {
  await setBreaks(agency.account.fake, agency.account.apiKey, breaks)
}

test('a request’s parts are OK up to the first that fails, which fails, and not reached after it', () => {
  expect(
    chain([
      { part: 'reach', failure: null },
      { part: 'api_key', failure: 'refused' },
      { part: 'rate_limit', failure: 'limited' },
    ]),
  ).toEqual([
    { part: 'reach', status: 'ok', message: null },
    { part: 'api_key', status: 'failing', message: 'refused' },
    { part: 'rate_limit', status: 'not_reached', message: null },
  ])
})

test('a secret is masked wherever it appears, keeping at most its last four characters', () => {
  const key = 'key_2f6c1a52-made-up-0001'
  expect(masked(`the API key ${key} is refused, ${key}`, [key, 'short'])).toBe(
    'the API key ••••0001 is refused, ••••0001',
  )
  expect(masked('secret short here', ['short'])).toBe('secret •••• here')
})

test('the webhook fails when a call that ended after the newest one a webhook brought came only through the API', () => {
  const call = (callId: string, at: Date, cameByWebhook: boolean) => ({
    callId,
    startedAt: at.toISOString(),
    durationSeconds: 60,
    cameByWebhook,
  })
  const newest = {
    receivedAt: minutes(2).toISOString(),
    accepted: true,
    refusedBecause: null,
  }
  const calls = [
    call('ca_1', minutes(1), true),
    call('ca_2', minutes(20), false),
  ]
  expect(
    webhookFindings(calls, newest, minutes(0), minutes(30)).map(
      (f) => f.status,
    ),
  ).toEqual(['failing', 'not_reached'])
  // Its webhook may still be on its way.
  expect(
    webhookFindings(calls, newest, minutes(0), minutes(22)).map(
      (f) => f.status,
    ),
  ).toEqual(['ok', 'ok'])
  // With no webhook yet, a call that ended after the webhook was first checked should have come by one.
  const apiOnly = [call('ca_2', minutes(20), false)]
  expect(
    webhookFindings(apiOnly, null, minutes(0), minutes(30)).map(
      (f) => f.status,
    ),
  ).toEqual(['failing', 'not_reached'])
  // One that ended before, such as a first read's history, is not expected to have.
  expect(
    webhookFindings(apiOnly, null, minutes(25), minutes(30)).map(
      (f) => f.status,
    ),
  ).toEqual(['ok', 'ok'])
  // Before its first check there is nothing to compare with.
  expect(
    webhookFindings(apiOnly, null, null, minutes(30)).map((f) => f.status),
  ).toEqual(['ok', 'ok'])
})

test('with the fake healthy, every part is OK, and each part’s first check is logged', async ({
  onTestFinished,
}) => {
  const agency = await healthyAgency(onTestFinished)
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  const { statuses: found, rows } = await statuses(agency)
  expect(found).toEqual(allOk)
  expect(rows.every((row) => row.failing_since === null)).toBe(true)
  expect(await changesOf(agency, 'webhook')).toEqual([
    { at: minutes(10).toISOString(), from: null, to: 'ok' },
  ])
})

test('a call tracker that can’t be reached fails Reaching it, and the rest of the read is not reached', async () => {
  const agency = await newAgencyWithoutFake()
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  expect((await statuses(agency)).statuses).toEqual({
    ...allOk,
    reach: 'failing',
    api_key: 'not_reached',
    rate_limit: 'not_reached',
    scheduled_read: 'not_reached',
    recordings: 'not_reached',
  })
})

test('a refused API key fails only the API key, masked; the rest of the read is not reached; and switching it back turns them OK', async ({
  onTestFinished,
}) => {
  const agency = await healthyAgency(onTestFinished)
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  await throwSwitch(agency, { refuseKey: true })
  await checkConnection(agency.admin, agency.connectionId, minutes(20))
  const broken = await statuses(agency)
  expect(broken.statuses).toEqual({
    ...allOk,
    api_key: 'failing',
    rate_limit: 'not_reached',
    scheduled_read: 'not_reached',
    recordings: 'not_reached',
  })
  const keyRow = broken.rows.find((row) => row.part === 'api_key')
  expect(keyRow?.message).toContain('answered 401')
  expect(keyRow?.message).toContain('••••')
  expect(keyRow?.message).not.toContain(agency.account.apiKey)
  expect(keyRow?.failing_since).not.toBeNull()

  await throwSwitch(agency, { refuseKey: false })
  await checkConnection(agency.admin, agency.connectionId, minutes(30))
  expect((await statuses(agency)).statuses).toEqual(allOk)
  // The failure has healed, and still shows among the changes.
  expect(await changesOf(agency, 'api_key')).toEqual([
    { at: minutes(10).toISOString(), from: null, to: 'ok' },
    { at: minutes(20).toISOString(), from: 'ok', to: 'failing' },
    { at: minutes(30).toISOString(), from: 'failing', to: 'ok' },
  ])
})

test('a rate limit fails only the rate limit, the rest of the read is not reached, and switching it back turns them OK', async ({
  onTestFinished,
}) => {
  const agency = await healthyAgency(onTestFinished)
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  await throwSwitch(agency, { rateLimit: true })
  await checkConnection(agency.admin, agency.connectionId, minutes(20))
  expect((await statuses(agency)).statuses).toEqual({
    ...allOk,
    rate_limit: 'failing',
    scheduled_read: 'not_reached',
    recordings: 'not_reached',
  })
  await throwSwitch(agency, { rateLimit: false })
  await checkConnection(agency.admin, agency.connectionId, minutes(30))
  expect((await statuses(agency)).statuses).toEqual(allOk)
})

test('a recording that is gone fails only recording downloads, and switching it back turns them OK once it is tried again', async ({
  onTestFinished,
}) => {
  const agency = await healthyAgency(onTestFinished)
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  await throwSwitch(agency, { recordingGone: true })
  const added = await finishedCall(agency, minutes(12))
  await checkConnection(agency.admin, agency.connectionId, minutes(20))
  const broken = await statuses(agency)
  expect(broken.statuses).toEqual({ ...allOk, recordings: 'failing' })
  expect(
    broken.rows.find((row) => row.part === 'recordings')?.message,
  ).toContain(`Recording of ${added.call.id} answered 410`)

  await throwSwitch(agency, { recordingGone: false })
  // A recording that failed is tried again an hour later.
  await checkConnection(agency.admin, agency.connectionId, minutes(90))
  expect((await statuses(agency)).statuses).toEqual(allOk)
})

test('a webhook signed with the wrong secret fails only refused deliveries, and switching it back turns them OK', async ({
  onTestFinished,
}) => {
  const agency = await healthyAgency(onTestFinished)
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  await throwSwitch(agency, { wrongSecret: true })
  await finishedCall(agency, minutes(12))
  await checkConnection(agency.admin, agency.connectionId, minutes(20))
  const broken = await statuses(agency)
  expect(broken.statuses).toEqual({ ...allOk, refused: 'failing' })
  expect(broken.rows.find((row) => row.part === 'refused')?.message).toContain(
    'wrong signature',
  )
  expect(
    broken.rows.some((row) =>
      row.message?.includes(agency.account.webhookSecret),
    ),
  ).toBe(false)

  await throwSwitch(agency, { wrongSecret: false })
  await finishedCall(agency, minutes(22))
  await checkConnection(agency.admin, agency.connectionId, minutes(30))
  expect((await statuses(agency)).statuses).toEqual(allOk)
})

test('calls that send no webhook fail only the webhook’s latest delivery, refused deliveries are not reached, and switching it back turns them OK', async ({
  onTestFinished,
}) => {
  const agency = await healthyAgency(onTestFinished)
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  await throwSwitch(agency, { noWebhooks: true })
  const missed = await finishedCall(agency, minutes(12))
  await checkConnection(agency.admin, agency.connectionId, minutes(20))
  const broken = await statuses(agency)
  expect(broken.statuses).toEqual({
    ...allOk,
    webhook: 'failing',
    refused: 'not_reached',
  })
  expect(broken.rows.find((row) => row.part === 'webhook')?.message).toContain(
    missed.call.id,
  )

  await throwSwitch(agency, { noWebhooks: false })
  await finishedCall(agency, minutes(22))
  await checkConnection(agency.admin, agency.connectionId, minutes(30))
  expect((await statuses(agency)).statuses).toEqual(allOk)
  expect(await changesOf(agency, 'webhook')).toEqual([
    { at: minutes(10).toISOString(), from: null, to: 'ok' },
    { at: minutes(20).toISOString(), from: 'ok', to: 'failing' },
    { at: minutes(30).toISOString(), from: 'failing', to: 'ok' },
  ])
})

test('staff see only their own agency’s health, and nobody but the checks writes it', async ({
  onTestFinished,
}) => {
  const agency = await healthyAgency(onTestFinished)
  await checkConnection(agency.admin, agency.connectionId, minutes(10))
  const other = await newAgencyWithoutFake()
  const outsider = await newStaff(other.id)
  const seen = await outsider.db.from('health').select('part').limit(10)
  expect(seen.data).toEqual([])
  const written = await agency.admin.from('health').insert({
    connection_id: agency.connectionId,
    agency_id: agency.id,
    part: 'reach',
    status: 'ok',
    checked_at: now.toISOString(),
    first_checked_at: now.toISOString(),
  })
  expect(written.error).not.toBeNull()
  const staff = await newStaff(agency.id)
  const called = await staff.db.rpc('record_health', {
    p_connection_id: agency.connectionId,
    p_checked_at: now.toISOString(),
    p_findings: [],
  })
  expect(called.error).not.toBeNull()
})
