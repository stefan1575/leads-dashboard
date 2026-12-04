import { createServer } from 'node:http'
import { afterEach, describe, expect, test } from 'vitest'
import { createFake, sign, signatureHeader, switchNames } from './fake.ts'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'

import type { Fake, SwitchName, WebhookPayload } from './fake.ts'
import type { Call, Company, Text, TrackingNumber } from './world.ts'

const apiKey = 'test-key'
const secret = 'test-secret'
const now = new Date('2026-06-01T12:00:00Z')

const servers: Array<Server> = []
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise((resolve) => server.close(resolve))),
  )
})

async function listen(server: Server): Promise<string> {
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const { port } = server.address() as AddressInfo
  return `http://localhost:${String(port)}`
}

interface Received {
  body: string
  signature: string | undefined
}

/** A webhook receiver, and what it received. */
async function receiver(): Promise<{ url: string; received: Array<Received> }> {
  const received: Array<Received> = []
  const url = await listen(
    createServer((request, response) => {
      let body = ''
      request.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')))
      request.on('end', () => {
        const header = request.headers[signatureHeader]
        received.push({
          body,
          signature: typeof header === 'string' ? header : undefined,
        })
        response.end()
      })
    }),
  )
  return { url, received }
}

async function start(
  options: {
    seed?: number
    switches?: Partial<Record<SwitchName, boolean>>
  } = {},
) {
  const hook = await receiver()
  const fake = createFake({
    seed: options.seed ?? 7,
    apiKey,
    webhookUrl: hook.url,
    webhookSecret: secret,
    switches: options.switches ?? {},
    clock: () => now,
  })
  const url = await listen(createServer(fake.handle))
  const get = (path: string) =>
    fetch(`${url}${path}`, { headers: { authorization: `Bearer ${apiKey}` } })
  return { fake, url, get, received: hook.received }
}

async function json<T>(response: Response): Promise<T> {
  expect(response.status).toBe(200)
  return (await response.json()) as T
}

describe('the API', () => {
  test('lists made-up companies, numbers, calls and texts', async () => {
    const { get } = await start()
    const companies = await json<{ data: Array<Company> }>(
      await get('/v1/companies'),
    )
    const numbers = await json<{ data: Array<TrackingNumber> }>(
      await get('/v1/numbers'),
    )
    const calls = await json<{ data: Array<Call> }>(await get('/v1/calls'))
    const texts = await json<{ data: Array<Text> }>(await get('/v1/texts'))
    expect(companies.data.length).toBeGreaterThanOrEqual(3)
    expect(numbers.data.length).toBeGreaterThanOrEqual(companies.data.length)
    expect(numbers.data.every((n) => n.source.length > 0)).toBe(true)
    expect(calls.data.length).toBeGreaterThan(10)
    expect(texts.data.length).toBeGreaterThan(0)
    expect(new Set(calls.data.map((c) => c.direction))).toEqual(
      new Set(['inbound', 'outbound']),
    )
    expect(new Set(calls.data.map((c) => c.status))).toEqual(
      new Set(['answered', 'missed']),
    )
    expect(new Set(texts.data.map((t) => t.direction))).toEqual(
      new Set(['inbound', 'outbound']),
    )
  })

  test('without its history, lists the same companies, numbers and people, and only the calls and texts made since', async () => {
    const full = createFake({
      seed: 1,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
    })
    const fake = createFake({
      seed: 1,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
      history: false,
    })
    const url = await listen(createServer(fake.handle))
    const get = (path: string) =>
      fetch(`${url}${path}`, { headers: { authorization: `Bearer ${apiKey}` } })
    expect(fake.world.companies).toEqual(full.world.companies)
    expect(fake.world.numbers).toEqual(full.world.numbers)
    expect(fake.world.people).toEqual(full.world.people)
    expect(
      (await json<{ data: Array<Call> }>(await get('/v1/calls'))).data,
    ).toEqual([])
    expect(
      (await json<{ data: Array<Text> }>(await get('/v1/texts'))).data,
    ).toEqual([])
    const call = await fake.finishCall()
    const text = fake.sendText()
    expect(
      (await json<{ data: Array<Call> }>(await get('/v1/calls'))).data,
    ).toEqual([call])
    expect(
      (await json<{ data: Array<Text> }>(await get('/v1/texts'))).data,
    ).toEqual([text])
  })

  test('filters by company and by time, and finds one call', async () => {
    const { fake, get } = await start()
    const company = fake.world.companies[0]
    const middle = fake.world.calls[5]
    if (company === undefined || middle === undefined) throw new Error('empty')
    const own = await json<{ data: Array<Call> }>(
      await get(`/v1/calls?company=${company.id}`),
    )
    expect(own.data.length).toBeGreaterThan(0)
    expect(own.data.every((c) => c.companyId === company.id)).toBe(true)
    const since = await json<{ data: Array<Call> }>(
      await get(`/v1/calls?since=${encodeURIComponent(middle.finishedAt)}`),
    )
    expect(since.data.every((c) => c.finishedAt > middle.finishedAt)).toBe(true)
    expect(await json<Call>(await get(`/v1/calls/${middle.id}`))).toEqual(
      middle,
    )
  })

  test('a poll by finish time gets a call that was in progress at the last poll', async () => {
    const hook = await receiver()
    const fake = createFake({
      seed: 1,
      apiKey,
      webhookUrl: hook.url,
      webhookSecret: secret,
      switches: { noWebhooks: true },
      clock: () => now,
    })
    const url = await listen(createServer(fake.handle))
    const lastPoll = new Date(now.getTime() - 1000).toISOString()
    const poll = async () =>
      json<{ data: Array<Call> }>(
        await fetch(`${url}/v1/calls?since=${encodeURIComponent(lastPoll)}`, {
          headers: { authorization: `Bearer ${apiKey}` },
        }),
      )
    expect((await poll()).data).toEqual([])
    const call = await fake.finishCall()
    expect(call.startedAt < lastPoll).toBe(true)
    expect(call.finishedAt > lastPoll).toBe(true)
    expect((await poll()).data.map((c) => c.id)).toEqual([call.id])
    expect(hook.received).toEqual([])
  })

  test('serves a short audio recording for each answered call', async () => {
    const { fake, get } = await start()
    const answered = fake.world.calls.find((c) => c.status === 'answered')
    const missed = fake.world.calls.find((c) => c.status === 'missed')
    if (answered === undefined || missed === undefined) throw new Error('none')
    const response = await get(`/v1/recordings/${answered.id}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('audio/wav')
    const audio = Buffer.from(await response.arrayBuffer())
    expect(audio.subarray(0, 4).toString()).toBe('RIFF')
    expect(audio.length).toBeGreaterThan(8000)
    expect((await get(`/v1/recordings/${missed.id}`)).status).toBe(404)
  })

  test('needs the API key', async () => {
    const { url } = await start()
    expect((await fetch(`${url}/v1/calls`)).status).toBe(401)
  })
})

describe('the made-up world', () => {
  const at = new Date('2026-06-01T12:00:00Z')
  const who = (fake: Fake) => ({
    companies: fake.world.companies,
    numbers: fake.world.numbers,
    people: fake.world.people,
  })
  const make = (seed: number) =>
    createFake({
      seed,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
      clock: () => at,
    })

  test('the same seed makes the same companies, numbers and people', () => {
    expect(who(make(42))).toEqual(who(make(42)))
    expect(who(make(42))).not.toEqual(who(make(43)))
  })

  test('every company has a number nobody has called, and some numbers no longer take calls', async () => {
    const fake = make(1)
    for (let i = 0; i < 30; i++) await fake.tick()
    const used = new Set([
      ...fake.world.calls.map((c) => c.trackingNumberId),
      ...fake.world.texts.map((t) => t.trackingNumberId),
    ])
    for (const company of fake.world.companies) {
      const own = fake.world.numbers.filter((n) => n.companyId === company.id)
      expect(own.some((n) => n.active && !used.has(n.id))).toBe(true)
    }
    expect(fake.world.numbers.some((n) => !n.active)).toBe(true)
  })

  test('every Lead state has examples, at every company', () => {
    for (const seed of [1, 2, 3, 42]) {
      const fake = make(seed)
      for (const company of fake.world.companies) {
        const states = leadStates(fake, company.id)
        expect(new Set(states.values()), `seed ${String(seed)}`).toEqual(
          new Set(['Never reached', 'Needs follow-up', 'Reached']),
        )
        const inboundCalls = new Map<string, number>()
        for (const call of fake.world.calls) {
          if (call.companyId !== company.id || call.direction !== 'inbound')
            continue
          inboundCalls.set(
            call.contactNumber,
            (inboundCalls.get(call.contactNumber) ?? 0) + 1,
          )
        }
        expect(Math.max(...inboundCalls.values())).toBeGreaterThan(1)
      }
    }
  })

  test('every Lead state has examples in the last 30 days, at every company', () => {
    const cutoff = new Date(at.getTime() - 30 * 24 * 3600_000).toISOString()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 42]) {
      const fake = make(seed)
      for (const company of fake.world.companies) {
        const states = leadStates(fake, company.id, cutoff)
        expect(
          new Set(states.values()),
          `seed ${String(seed)} ${company.id}`,
        ).toEqual(new Set(['Never reached', 'Needs follow-up', 'Reached']))
      }
    }
  })

  test('everything happened in the past', () => {
    const fake = make(5)
    expect(fake.world.calls.every((c) => new Date(c.startedAt) < at)).toBe(true)
    expect(fake.world.texts.every((t) => new Date(t.sentAt) < at)).toBe(true)
  })

  test('every number is in the range set aside for fiction', () => {
    const fake = make(9)
    for (let i = 0; i < 50; i++) fake.sendText()
    const fictional = /^\+1\d{3}5550(1\d\d)$/
    for (const number of [
      ...fake.world.numbers.map((n) => n.number),
      ...fake.world.people.map((p) => p.number),
    ]) {
      expect(number).toMatch(fictional)
    }
  })
})

describe('webhooks', () => {
  test('each new finished call is sent once, signed', async () => {
    const { fake, received } = await start()
    expect(received).toEqual([])
    const first = await fake.finishCall()
    const second = await fake.finishCall()
    expect(received).toHaveLength(2)
    const payloads = received.map((r) => JSON.parse(r.body) as WebhookPayload)
    expect(payloads.map((p) => p.call)).toEqual([first, second])
    expect(payloads.map((p) => p.type)).toEqual([
      'call.finished',
      'call.finished',
    ])
    for (const { body, signature } of received) {
      expect(signature).toBe(sign(secret, body))
    }
  })

  test('the trickle keeps adding calls and texts the API lists', async () => {
    const { fake, get } = await start()
    const before = fake.world.calls.length + fake.world.texts.length
    for (let i = 0; i < 10; i++) await fake.tick()
    const calls = await json<{ data: Array<Call> }>(await get('/v1/calls'))
    const texts = await json<{ data: Array<Text> }>(await get('/v1/texts'))
    expect(calls.data.length + texts.data.length).toBe(before + 10)
  })
})

/** What every part looks like from outside: the API, a recording, and the webhook. */
async function probe(switches: Partial<Record<SwitchName, boolean>>) {
  const { fake, get, received } = await start({ switches })
  const answered = fake.world.calls.find((c) => c.hasRecording)
  if (answered === undefined) throw new Error('no answered call')
  // A connection closed without an answer is `dropped`.
  const status = (response: Promise<Response>) =>
    response.then(
      (r): number | 'dropped' => r.status,
      () => 'dropped' as const,
    )
  const api = await status(get('/v1/calls'))
  const recording = await status(get(`/v1/recordings/${answered.id}`))
  await fake.finishCall()
  const [hook] = received
  const webhook =
    hook === undefined
      ? 'none'
      : hook.signature === sign(secret, hook.body)
        ? 'signed'
        : 'badly signed'
  return { api, recording, webhook }
}

describe('each switch breaks its one part and nothing else', () => {
  const working: Awaited<ReturnType<typeof probe>> = {
    api: 200,
    recording: 200,
    webhook: 'signed',
  }
  const broken: Record<SwitchName, Partial<typeof working>> = {
    dropConnections: { api: 'dropped', recording: 'dropped' },
    serverError: { api: 500, recording: 500 },
    wrongSigningSecret: { webhook: 'badly signed' },
    refuseApiKey: { api: 401, recording: 401 },
    rateLimit: { api: 429, recording: 429 },
    recordingGone: { recording: 404 },
    noWebhooks: { webhook: 'none' },
  }

  test('with no switch on, everything works', async () => {
    expect(await probe({})).toEqual(working)
  })

  test.each(switchNames)('%s', async (name) => {
    expect(await probe({ [name]: true })).toEqual({
      ...working,
      ...broken[name],
    })
  })

  test('switches can be flipped while it runs', async () => {
    const { url, get } = await start()
    const flip = (on: boolean) =>
      fetch(`${url}/control/switches`, {
        method: 'PUT',
        body: JSON.stringify({ rateLimit: on }),
      })
    await flip(true)
    expect((await get('/v1/calls')).status).toBe(429)
    await flip(false)
    expect((await get('/v1/calls')).status).toBe(200)
  })
})

type State = 'Never reached' | 'Needs follow-up' | 'Reached'

/** A rough Lead state per person, enough to show the history has every kind. */
function leadStates(
  fake: Fake,
  companyId: string,
  since = '',
): Map<string, State> {
  const events = [
    ...fake.world.calls.map((c) => ({
      who: c.contactNumber,
      companyId: c.companyId,
      at: c.startedAt,
      contact: c.status === 'answered',
      fromPerson: c.direction === 'inbound',
    })),
    ...fake.world.texts.map((t) => ({
      who: t.contactNumber,
      companyId: t.companyId,
      at: t.sentAt,
      contact: t.direction === 'outbound',
      fromPerson: t.direction === 'inbound',
    })),
  ]
    .filter((e) => e.companyId === companyId && e.at > since)
    .sort((a, b) => a.at.localeCompare(b.at))
  const contacted = new Set<string>()
  const waiting = new Set<string>()
  for (const event of events) {
    if (event.contact) {
      contacted.add(event.who)
      waiting.delete(event.who)
    } else if (event.fromPerson) {
      waiting.add(event.who)
    }
  }
  const states = new Map<string, State>()
  for (const { who } of events) {
    states.set(
      who,
      !contacted.has(who)
        ? 'Never reached'
        : waiting.has(who)
          ? 'Needs follow-up'
          : 'Reached',
    )
  }
  return states
}
