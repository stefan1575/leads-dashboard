import { expect, test } from 'vitest'
import { byDay } from '../../src/domain/activity.ts'
import type { ActivityItem } from '../../src/domain/activity.ts'
import {
  goneAnswersBeforeGivingUp,
  recordingDue,
  recordingState,
  triesOf,
} from '../../src/domain/recording.ts'
import { setBreaks } from '../../src/fakes/call-tracker/control.ts'
import { clientActivity, recordingOf } from '../../src/server/activity.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { findConnection, take } from '../../src/server/intake/deliveries.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { recordingResponse } from '../../src/server/recording-response.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const hours = (count: number): Date =>
  new Date(now.getTime() + count * 60 * 60 * 1000)

function text(id: string, at: string): ActivityItem {
  return {
    kind: 'text',
    id,
    trackerId: id,
    companyId: 'co_1',
    companyName: null,
    trackingNumber: '+12025550100',
    customerNumber: '+12025550101',
    customerName: null,
    direction: 'inbound',
    at,
    body: id,
    source: null,
    recording: 'none',
  }
}

test('Activity puts calls and texts under their UTC day, the newest day and the newest of each day first', () => {
  const days = byDay([
    text('a', '2026-11-28T09:00:00.000Z'),
    text('b', '2026-11-29T23:59:00.000Z'),
    text('c', '2026-11-28T18:30:00.000Z'),
    text('d', '2026-11-30T00:00:00.000Z'),
  ])
  expect(
    days.map((day) => [day.day, day.items.map((item) => item.id)]),
  ).toEqual([
    ['2026-11-30', ['d']],
    ['2026-11-29', ['b']],
    ['2026-11-28', ['c', 'a']],
  ])
})

test('a recording the call tracker keeps saying is gone is shown as gone, and is not asked for again after a few answers', () => {
  const gone = (at: Date) => ({
    accepted: false,
    status: 410,
    receivedAt: at.toISOString(),
  })
  expect(recordingState(true, triesOf([]))).toBe('waiting')
  expect(recordingState(false, triesOf([]))).toBe('none')
  const once = triesOf([gone(now)])
  expect(recordingState(true, once)).toBe('gone')
  expect(recordingDue(once, hours(0.5))).toBe(false)
  expect(recordingDue(once, hours(1))).toBe(true)
  const unreachable = triesOf(
    Array.from({ length: 10 }, (_, index) => ({
      accepted: false,
      status: null,
      receivedAt: hours(index).toISOString(),
    })),
  )
  expect(recordingState(true, unreachable)).toBe('waiting')
  expect(recordingDue(unreachable, hours(24 * 30))).toBe(true)
  const givenUp = triesOf(
    Array.from({ length: goneAnswersBeforeGivingUp }, (_, index) =>
      gone(hours(index)),
    ),
  )
  expect(recordingDue(givenUp, hours(24 * 365))).toBe(false)
  expect(
    recordingState(
      true,
      triesOf([gone(now), { ...gone(hours(1)), accepted: true }]),
    ),
  ).toBe('ready')
})

test('a client’s Activity lists only its own calls and texts of the last 30 days, each with its Source, and its recordings play in part or whole', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await readConnection(agency.admin, agency.connectionId, now)
  const staff = await newStaff(agency.id)
  const [company] = await agency.account.companies()
  if (!company) throw new Error('the account has no companies')
  const client = await addClient(staff.db, agency.id, 'Harborview Dental')
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: company.id },
    client.id,
  )
  const numbers = await agency.account.numbers()
  const own = numbers.find((number) => number.companyId === company.id)
  if (!own) throw new Error('the company has no number')
  const connection = await findConnection(agency.admin, agency.connectionId)
  if (!connection) throw new Error('no connection')
  const old = {
    id: 'old-text',
    companyId: company.id,
    trackingNumber: own.number,
    customerNumber: '+12025550199',
    customerName: 'Morgan Example',
    direction: 'inbound',
    body: 'An inquiry from long ago',
    sentAt: '2026-10-25T12:00:00Z',
  }
  await take(agency.admin, {
    connection,
    receivedAt: now,
    channel: 'api',
    kind: 'texts',
    about: null,
    request: '/v1/texts',
    status: 200,
    contentType: 'application/json',
    signature: null,
    body: new TextEncoder().encode(JSON.stringify({ texts: [old] })),
    refusedBecause: null,
  })

  const activity = await clientActivity(staff.db, client.id, now)
  expect(activity.until).toBe(now.toISOString())
  expect(activity.since).toBe('2026-10-31T12:00:00.000Z')
  const items = activity.days.flatMap((day) => day.items)
  const expected = [
    ...(await agency.account.calls()),
    ...(await agency.account.texts()),
  ].filter((item) => item.companyId === company.id)
  expect(items.map((item) => item.trackerId).sort()).toEqual(
    expected.map((item) => item.id).sort(),
  )
  const sourceOf = new Map(
    numbers.map((number) => [number.number, number.source]),
  )
  for (const item of items)
    expect(item.source, item.trackerId).toBe(sourceOf.get(item.trackingNumber))

  const recorded = items.find(
    (item) => item.kind === 'call' && item.recording === 'ready',
  )
  if (!recorded) throw new Error('no recording was copied')
  const kept = await recordingOf(staff.db, recorded.id)
  if (!kept) throw new Error('the recording is not served')
  const whole = recordingResponse(new Request('http://app/'), kept)
  expect(whole.status).toBe(200)
  expect(whole.headers.get('accept-ranges')).toBe('bytes')
  const part = recordingResponse(
    new Request('http://app/', { headers: { range: 'bytes=10-19' } }),
    kept,
  )
  expect(part.status).toBe(206)
  expect(part.headers.get('content-range')).toBe(
    `bytes 10-19/${String(kept.bytes.length)}`,
  )
  expect(Buffer.from(await part.arrayBuffer())).toEqual(
    Buffer.from(kept.bytes.slice(10, 20)),
  )

  // With nothing new heard, the period still moves on with the time the page is read.
  const later = new Date('2027-01-30T12:00:00Z')
  expect((await clientActivity(staff.db, client.id, later)).days).toEqual([])

  const outsider = await newStaff((await newAgency(onTestFinished, { now })).id)
  expect(await clientActivity(outsider.db, client.id, now)).toEqual({
    since: '2026-10-31T12:00:00.000Z',
    until: now.toISOString(),
    days: [],
  })
  expect(await recordingOf(outsider.db, recorded.id)).toBeNull()
})

test('a recording the call tracker no longer has is shown as gone, and reads stop asking for it', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await setBreaks(agency.account.fake, agency.account.apiKey, {
    recordingGone: true,
  })
  const staff = await newStaff(agency.id)
  // The newest, so it is still in the period after the week of reads.
  const call = (await agency.account.calls())
    .filter((item) => item.recordingUrl)
    .at(-1)
  if (!call) throw new Error('no seeded recording')
  const client = await addClient(staff.db, agency.id, 'Bluebell Roofing')
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: call.companyId },
    client.id,
  )
  const attempts = async (): Promise<number> => {
    const { count, error } = await agency.admin
      .from('deliveries')
      .select('id', { count: 'exact', head: true })
      .eq('agency_id', agency.id)
      .eq('kind', 'recording')
      .eq('about', call.id)
    if (error) throw new Error(error.message)
    return count ?? 0
  }

  for (const at of [0, 1, 3, 7, 24 * 7])
    await readConnection(agency.admin, agency.connectionId, hours(at))
  expect(await attempts()).toBe(goneAnswersBeforeGivingUp)
  const item = (await clientActivity(staff.db, client.id, now)).days
    .flatMap((day) => day.items)
    .find((each) => each.trackerId === call.id)
  expect(item?.recording).toBe('gone')
})
