// The fake call tracker: its API, its webhooks, the trickle of new calls and
// texts, and the switches that break one part at a time.

import { createHmac } from 'node:crypto'

import { createRandom } from './random.ts'
import { recordingFor } from './recording.ts'
import { Recorder, callId, createWorld, textId } from './world.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Call, Direction, Person, Text, World } from './world.ts'

export const switchNames = [
  /** The API closes every connection without answering, as if it were down. */
  'dropConnections',
  /** Webhooks are signed with a secret the app doesn't know. */
  'wrongSigningSecret',
  /** The API refuses every API key. */
  'refuseApiKey',
  /** The API answers every request with 429 Too Many Requests. */
  'rateLimit',
  /** The API answers every request with 500 Internal Server Error. */
  'serverError',
  /** Recordings are gone: fetching one answers 404. */
  'recordingGone',
  /** No webhooks are sent. */
  'noWebhooks',
] as const
export type SwitchName = (typeof switchNames)[number]
export type Switches = Record<SwitchName, boolean>

export const signatureHeader = 'x-call-tracker-signature'

/** The signature the app checks: `sha256=` and the HMAC-SHA256 of the raw body, in hex. */
export function sign(secret: string, body: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`
}

export interface WebhookPayload {
  type: 'call.finished'
  call: Call
}

export interface FakeOptions {
  seed: number
  apiKey: string
  /** Where each finished call is sent; null sends none. */
  webhookUrl: string | null
  webhookSecret: string
  switches?: Partial<Switches>
  /** The time now; the history is made up counting back from its first answer. */
  clock?: () => Date
  /**
   * False starts with nobody having called or texted yet, for a test about
   * what happens from now on: the first read then has no history of calls
   * and recordings to copy. The same companies, numbers and people either way.
   */
  history?: boolean
}

export interface Fake {
  world: World
  switches: Switches
  /** Each webhook sent: the call and the answer's status, or null when it couldn't be delivered. */
  webhooksSent: Array<{ callId: string; status: number | null }>
  handle: (request: IncomingMessage, response: ServerResponse) => void
  /** A new call finishes now, and is sent to the webhook. */
  finishCall: () => Promise<Call>
  /** A new text is sent or received now. */
  sendText: () => Text
  /** The trickle: now and then a call, otherwise a text. */
  tick: () => Promise<Call | Text>
}

const perPage = 100

export function createFake(options: FakeOptions): Fake {
  const clock = options.clock ?? (() => new Date())
  const world = createWorld(options.seed, clock())
  if (options.history === false) {
    world.calls = []
    world.texts = []
  }
  const switches: Switches = {
    dropConnections: false,
    serverError: false,
    wrongSigningSecret: false,
    refuseApiKey: false,
    rateLimit: false,
    recordingGone: false,
    noWebhooks: false,
    ...options.switches,
  }
  const webhooksSent: Fake['webhooksSent'] = []
  // A separate stream for what happens from now on, so the world itself depends only on the seed.
  const random = createRandom(options.seed ^ 0x9e3779b9)

  const pickPerson = (allowNew: boolean): Person => {
    if (allowNew && random.chance(0.3)) {
      const company = random.pick(world.companies)
      const trackingNumber = world.inUse.find((n) => n.companyId === company.id)
      if (trackingNumber !== undefined) {
        const prefix = trackingNumber.number.slice(0, -3)
        const taken = new Set([
          ...world.people.map((p) => p.number),
          ...world.numbers.map((n) => n.number),
        ])
        const free: Array<string> = []
        for (let suffix = 100; suffix <= 199; suffix++) {
          const number = `${prefix}${String(suffix)}`
          if (!taken.has(number)) free.push(number)
        }
        if (free.length > 0) {
          const existing = random.pick(world.people)
          const person: Person = {
            companyId: company.id,
            name: existing.name.split(' ').reverse().join(' '),
            number: random.pick(free),
          }
          world.people.push(person)
          return person
        }
      }
    }
    return random.pick(world.people)
  }

  const sendWebhook = async (call: Call): Promise<void> => {
    if (options.webhookUrl === null || switches.noWebhooks) return
    const payload: WebhookPayload = { type: 'call.finished', call }
    const body = JSON.stringify(payload)
    const secret = switches.wrongSigningSecret
      ? `not-${options.webhookSecret}`
      : options.webhookSecret
    try {
      const response = await fetch(options.webhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [signatureHeader]: sign(secret, body),
        },
        body,
      })
      webhooksSent.push({ callId: call.id, status: response.status })
    } catch {
      webhooksSent.push({ callId: call.id, status: null })
    }
  }

  const finishCall = async (): Promise<Call> => {
    const person = pickPerson(true)
    const direction: Direction = random.chance(0.2) ? 'outbound' : 'inbound'
    const status = random.chance(0.6) ? 'answered' : 'missed'
    const finishedAt = clock().getTime()
    const recorder = new Recorder(random, world.inUse)
    recorder.call(person, direction, status, finishedAt)
    const [draft] = recorder.finish().calls
    if (draft === undefined) throw new Error('no call was made')
    // The call started earlier and has just finished.
    const call: Call = {
      ...draft,
      id: callId(world.calls.length + 1),
      startedAt: new Date(
        finishedAt - draft.durationSeconds * 1000,
      ).toISOString(),
      finishedAt: new Date(finishedAt).toISOString(),
    }
    world.calls.push(call)
    await sendWebhook(call)
    return call
  }

  const sendText = (): Text => {
    const person = pickPerson(true)
    const direction: Direction = random.chance(0.3) ? 'outbound' : 'inbound'
    const recorder = new Recorder(random, world.inUse)
    recorder.text(person, direction, clock().getTime())
    const [draft] = recorder.finish().texts
    if (draft === undefined) throw new Error('no text was sent')
    const text: Text = { ...draft, id: textId(world.texts.length + 1) }
    world.texts.push(text)
    return text
  }

  const handle = (request: IncomingMessage, response: ServerResponse): void => {
    route(request, response).catch((error: unknown) => {
      send(response, 500, { error: String(error) })
    })
  }

  const route = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    const url = new URL(request.url ?? '/', 'http://fake')
    const method = request.method ?? 'GET'
    const path = url.pathname

    // The controls belong to the fake, not to the call tracker it plays.
    if (path === '/control' && method === 'GET') {
      send(response, 200, {
        switches,
        webhookUrl: options.webhookUrl,
        webhooksSent,
      })
      return
    }
    if (path === '/control/switches' && method === 'PUT') {
      const body = await readJson(request)
      for (const name of switchNames) {
        const value = body[name]
        if (typeof value === 'boolean') switches[name] = value
      }
      send(response, 200, { switches })
      return
    }
    if (path === '/control/calls' && method === 'POST') {
      send(response, 201, await finishCall())
      return
    }
    if (path === '/control/texts' && method === 'POST') {
      send(response, 201, sendText())
      return
    }

    if (!path.startsWith('/v1/')) {
      send(response, 404, { error: 'Not found' })
      return
    }
    if (switches.dropConnections) {
      request.socket.destroy()
      return
    }
    const authorization = request.headers.authorization ?? ''
    if (switches.refuseApiKey || authorization !== `Bearer ${options.apiKey}`) {
      // Like many a real API, it says back the key it was given.
      send(response, 401, {
        error: `Invalid API key: ${authorization.replace(/^Bearer /, '')}`,
      })
      return
    }
    if (switches.rateLimit) {
      response.setHeader('retry-after', '30')
      send(response, 429, { error: 'Rate limit exceeded' })
      return
    }
    if (switches.serverError) {
      send(response, 500, { error: 'Internal server error' })
      return
    }
    if (method !== 'GET') {
      send(response, 405, { error: 'This API only reads' })
      return
    }

    const company = url.searchParams.get('company')
    const since = url.searchParams.get('since')
    const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1)
    const forCompany = <T extends { companyId: string }>(items: Array<T>) =>
      company === null ? items : items.filter((i) => i.companyId === company)
    const after = <T>(items: Array<T>, time: (item: T) => string) =>
      since === null ? items : items.filter((i) => time(i) > since)
    const paged = <T>(items: Array<T>) => ({
      data: items.slice((page - 1) * perPage, page * perPage),
      page,
      hasMore: items.length > page * perPage,
    })

    if (path === '/v1/companies') {
      send(response, 200, { data: world.companies })
      return
    }
    if (path === '/v1/numbers') {
      send(response, 200, { data: forCompany(world.numbers) })
      return
    }
    if (path === '/v1/calls') {
      send(
        response,
        200,
        // By finish time, so a call in progress at the last poll is in the next one.
        paged(
          after(
            [...forCompany(world.calls)].sort((a, b) =>
              a.finishedAt.localeCompare(b.finishedAt),
            ),
            (c) => c.finishedAt,
          ),
        ),
      )
      return
    }
    if (path === '/v1/texts') {
      send(
        response,
        200,
        paged(after(forCompany(world.texts), (t) => t.sentAt)),
      )
      return
    }
    const callMatch = /^\/v1\/calls\/([^/]+)$/.exec(path)
    if (callMatch !== null) {
      const call = world.calls.find((c) => c.id === callMatch[1])
      if (call === undefined) send(response, 404, { error: 'No such call' })
      else send(response, 200, call)
      return
    }
    const recordingMatch = /^\/v1\/recordings\/([^/]+)$/.exec(path)
    if (recordingMatch !== null) {
      const call = world.calls.find((c) => c.id === recordingMatch[1])
      if (call === undefined || !call.hasRecording || switches.recordingGone) {
        send(response, 404, { error: 'No such recording' })
        return
      }
      const audio = recordingFor(call.id)
      response.writeHead(200, {
        'content-type': 'audio/wav',
        'content-length': String(audio.length),
      })
      response.end(audio)
      return
    }
    send(response, 404, { error: 'Not found' })
  }

  return {
    world,
    switches,
    webhooksSent,
    handle,
    finishCall,
    sendText,
    tick: () =>
      random.chance(0.6) ? finishCall() : Promise.resolve(sendText()),
  }
}

function send(response: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body)
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(text)
}

async function readJson(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  const chunks: Array<Buffer> = []
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text === '') return {}
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {}
  }
  return Object.fromEntries(Object.entries(parsed))
}
