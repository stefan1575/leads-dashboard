import { expect, test } from 'vitest'
import {
  addCall,
  addText,
  forgetCall,
  setBreaks,
} from '../../src/fakes/call-tracker/control.ts'
import { signedBy } from '../../src/fakes/call-tracker/signature.ts'
import type {
  Call,
  CallWebhook,
  Text,
} from '../../src/fakes/call-tracker/types.ts'
import {
  newFake,
  newFakeAccount,
  newWebhookAddress,
} from '../support/fake-call-tracker.ts'
import type { FakeAccount } from '../support/fake-call-tracker.ts'

const now = new Date('2026-11-30T12:00:00Z')

async function firstNumber(account: FakeAccount): Promise<string> {
  const [number] = await account.numbers()
  if (!number) throw new Error('the account has no numbers')
  return number.number
}

/** An answered inbound call on the account's first number, at the given time. */
async function answeredCall(account: FakeAccount, trackingNumber?: string) {
  return addCall(account.fake, account.apiKey, {
    trackingNumber: trackingNumber ?? (await firstNumber(account)),
    customerNumber: '+15125550142',
    customerName: 'Test Caller',
    direction: 'inbound',
    status: 'answered',
    startedAt: now.toISOString(),
    durationSeconds: 90,
  })
}

async function firstRecording(account: FakeAccount): Promise<string> {
  const call = (await account.calls()).find((c) => c.recordingUrl !== null)
  if (!call?.recordingUrl) throw new Error('no call has a recording')
  return new URL(call.recordingUrl).pathname
}

interface Event {
  at: string
  inbound: boolean
  contact: boolean
}

/** What each person's history shows, as the three Lead states read it. */
function statesOf(calls: Call[], texts: Text[]): Set<string> {
  const people = new Map<string, Event[]>()
  const add = (key: string, event: Event): void => {
    people.set(key, [...(people.get(key) ?? []), event])
  }
  for (const call of calls)
    add(`${call.companyId} ${call.customerNumber}`, {
      at: call.startedAt,
      inbound: call.direction === 'inbound',
      contact: call.status === 'answered' || call.direction === 'outbound',
    })
  for (const text of texts)
    add(`${text.companyId} ${text.customerNumber}`, {
      at: text.sentAt,
      inbound: text.direction === 'inbound',
      contact: text.direction === 'outbound',
    })
  const states = new Set<string>()
  for (const events of people.values()) {
    events.sort((a, b) => a.at.localeCompare(b.at))
    const lastContact = events.findLastIndex((e) => e.contact)
    if (lastContact === -1) states.add('never reached')
    else if (events.slice(lastContact + 1).some((e) => e.inbound))
      states.add('needs follow-up')
    else states.add('reached')
    if (events.filter((e) => e.inbound).length > 1)
      states.add('reached out more than once')
  }
  return states
}

test("the API lists an account's made-up companies, numbers, calls and texts, all in the 555-01XX range set aside for fiction", async ({
  onTestFinished,
}) => {
  const account = await newFakeAccount(await newFake(onTestFinished), { now })
  const companies = await account.companies()
  const numbers = await account.numbers()
  const calls = await account.calls()
  const texts = await account.texts()

  expect(companies.length).toBeGreaterThan(0)
  for (const company of companies)
    expect(numbers.filter((n) => n.companyId === company.id)).not.toEqual([])
  for (const number of numbers) expect(number.source).not.toBe('')
  expect(calls.length).toBeGreaterThan(0)
  expect(texts.length).toBeGreaterThan(0)
  const fictional = /^\+1\d{3}55501\d{2}$/
  for (const n of numbers) expect(n.number).toMatch(fictional)
  for (const m of [...calls, ...texts]) {
    expect(m.customerNumber).toMatch(fictional)
    expect(m.trackingNumber).toMatch(fictional)
  }
  for (const m of [...calls, ...texts])
    expect(Date.parse('startedAt' in m ? m.startedAt : m.sentAt)).toBeLessThan(
      now.getTime(),
    )
})

test('the same seed makes the same companies, numbers, people and history, and another seed makes others', async ({
  onTestFinished,
}) => {
  const fake = await newFake(onTestFinished)
  const one = await newFakeAccount(fake, { seed: 'same seed', now })
  const two = await newFakeAccount(fake, { seed: 'same seed', now })
  const other = await newFakeAccount(fake, { seed: 'other seed', now })
  const everything = async (account: FakeAccount) => ({
    companies: await account.companies(),
    numbers: await account.numbers(),
    calls: (await account.calls()).map((c) => ({ ...c, recordingUrl: null })),
    texts: await account.texts(),
  })

  expect(await everything(two)).toEqual(await everything(one))
  expect(await everything(other)).not.toEqual(await everything(one))
})

test('every company has people never reached, needing follow-up and reached, and some who reached out more than once', async ({
  onTestFinished,
}) => {
  const account = await newFakeAccount(await newFake(onTestFinished), { now })
  const calls = await account.calls()
  const texts = await account.texts()

  for (const company of await account.companies())
    expect(
      statesOf(
        calls.filter((c) => c.companyId === company.id),
        texts.filter((t) => t.companyId === company.id),
      ),
    ).toEqual(
      new Set([
        'never reached',
        'needs follow-up',
        'reached',
        'reached out more than once',
      ]),
    )
})

test('nothing changes unless asked: two reads with nothing added in between list the same calls and texts', async ({
  onTestFinished,
}) => {
  const account = await newFakeAccount(await newFake(onTestFinished), { now })
  const first = [await account.calls(), await account.texts()]
  const second = [await account.calls(), await account.texts()]
  expect(second).toEqual(first)
})

test('an added text shows in the list', async ({ onTestFinished }) => {
  const account = await newFakeAccount(await newFake(onTestFinished), { now })
  const text = await addText(account.fake, account.apiKey, {
    trackingNumber: await firstNumber(account),
    customerNumber: '+16025550177',
    direction: 'inbound',
    body: 'Is anyone free tomorrow?',
    sentAt: now.toISOString(),
  })
  expect((await account.texts()).at(-1)).toEqual(text)
})

test("an added finished call reaches the account's webhook address once, signed with the account's secret, and is listed", async ({
  onTestFinished,
}) => {
  const address = await newWebhookAddress(onTestFinished)
  const account = await newFakeAccount(await newFake(onTestFinished), {
    now,
    webhookUrl: address.url,
  })
  const added = await answeredCall(account)

  expect(added.webhook).toEqual({ sent: true, status: 200 })
  const received = address.onlySigned()
  expect(
    signedBy(account.webhookSecret, received.body, received.signature),
  ).toBe(true)
  const body = JSON.parse(received.body) as CallWebhook
  expect(body).toEqual({ event: 'call.completed', call: added.call })
  expect((await account.calls()).at(-1)).toEqual(added.call)
})

test("an answered call's recording is a short WAV file", async ({
  onTestFinished,
}) => {
  const account = await newFakeAccount(await newFake(onTestFinished), { now })
  const response = await account.get(await firstRecording(account))
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toBe('audio/wav')
  const audio = Buffer.from(await response.arrayBuffer())
  expect(audio.subarray(0, 4).toString()).toBe('RIFF')
  expect(audio.subarray(8, 12).toString()).toBe('WAVE')
})

/** Two accounts on one fake, each with its own webhook address. */
async function twoAccounts(onTestFinished: Parameters<typeof newFake>[0]) {
  const fake = await newFake(onTestFinished)
  const brokenAddress = await newWebhookAddress(onTestFinished)
  const otherAddress = await newWebhookAddress(onTestFinished)
  return {
    broken: await newFakeAccount(fake, { now, webhookUrl: brokenAddress.url }),
    brokenAddress,
    other: await newFakeAccount(fake, { now, webhookUrl: otherAddress.url }),
    otherAddress,
  }
}

test("the wrong-secret switch signs one account's webhooks with another secret, and nothing else", async ({
  onTestFinished,
}) => {
  const { broken, brokenAddress, other, otherAddress } =
    await twoAccounts(onTestFinished)
  await setBreaks(broken.fake, broken.apiKey, { wrongSecret: true })
  const added = await answeredCall(broken)
  await answeredCall(other)

  expect(added.webhook).toEqual({ sent: true, status: 200 })
  const wrong = brokenAddress.onlySigned()
  const right = otherAddress.onlySigned()
  expect(signedBy(broken.webhookSecret, wrong.body, wrong.signature)).toBe(
    false,
  )
  expect(JSON.parse(wrong.body)).toEqual({
    event: 'call.completed',
    call: added.call,
  })
  expect(signedBy(other.webhookSecret, right.body, right.signature)).toBe(true)
  expect((await broken.get('/v1/calls')).status).toBe(200)
})

test("the refused-key switch makes the API answer 401 to one account's key, and nothing else", async ({
  onTestFinished,
}) => {
  const { broken, brokenAddress, other } = await twoAccounts(onTestFinished)
  await setBreaks(broken.fake, broken.apiKey, { refuseKey: true })

  for (const path of ['/v1/companies', '/v1/numbers', '/v1/calls', '/v1/texts'])
    expect((await broken.get(path)).status).toBe(401)
  expect((await other.get('/v1/calls')).status).toBe(200)
  await setBreaks(broken.fake, broken.apiKey, { refuseKey: false })
  expect((await broken.get('/v1/calls')).status).toBe(200)
  expect(brokenAddress.received).toEqual([])
})

test('the rate-limit switch makes the API answer 429 to one account, and nothing else', async ({
  onTestFinished,
}) => {
  const { broken, brokenAddress, other } = await twoAccounts(onTestFinished)
  const number = await firstNumber(broken)
  await setBreaks(broken.fake, broken.apiKey, { rateLimit: true })
  const limited = await broken.get('/v1/calls')

  expect(limited.status).toBe(429)
  expect(limited.headers.get('retry-after')).toBe('60')
  expect((await other.get('/v1/calls')).status).toBe(200)
  await answeredCall(broken, number)
  expect(brokenAddress.received).toHaveLength(1)
})

test("the recording-gone switch makes one account's recordings answer 410, and nothing else", async ({
  onTestFinished,
}) => {
  const { broken, other } = await twoAccounts(onTestFinished)
  await setBreaks(broken.fake, broken.apiKey, { recordingGone: true })

  expect((await broken.get(await firstRecording(broken))).status).toBe(410)
  expect((await broken.get('/v1/calls')).status).toBe(200)
  expect((await other.get(await firstRecording(other))).status).toBe(200)
})

test("the no-webhooks switch stops one account's webhooks, and nothing else", async ({
  onTestFinished,
}) => {
  const { broken, brokenAddress, other, otherAddress } =
    await twoAccounts(onTestFinished)
  await setBreaks(broken.fake, broken.apiKey, { noWebhooks: true })
  const added = await answeredCall(broken)
  await answeredCall(other)

  expect(added.webhook).toEqual({
    sent: false,
    reason: 'webhooks switched off',
  })
  expect(brokenAddress.received).toEqual([])
  expect((await broken.calls()).at(-1)).toEqual(added.call)
  expect(otherAddress.received).toHaveLength(1)
})

test('two accounts share nothing: a call or text added to one does not show in the other', async ({
  onTestFinished,
}) => {
  const fake = await newFake(onTestFinished)
  const one = await newFakeAccount(fake, { seed: 'shared seed', now })
  const two = await newFakeAccount(fake, { seed: 'shared seed', now })
  const before = [await two.calls(), await two.texts()]
  await answeredCall(one)
  await addText(one.fake, one.apiKey, {
    trackingNumber: await firstNumber(one),
    customerNumber: '+16025550177',
    direction: 'outbound',
    body: 'We can come by Friday.',
    sentAt: now.toISOString(),
  })

  expect([await two.calls(), await two.texts()]).toEqual(before)
  expect((await one.calls()).length).toBe((before[0]?.length ?? 0) + 1)
})

test('a forgotten call is no longer listed, and other calls and accounts are as they were', async ({
  onTestFinished,
}) => {
  const fake = await newFake(onTestFinished)
  const one = await newFakeAccount(fake, { seed: 'forget seed', now })
  const two = await newFakeAccount(fake, { seed: 'forget seed', now })
  const [forgotten, ...kept] = await one.calls()
  if (!forgotten) throw new Error('the account has no calls')
  await forgetCall(fake, one.apiKey, forgotten.id)

  expect(await one.calls()).toEqual(kept)
  expect(await two.calls()).toEqual([forgotten, ...kept])
})
