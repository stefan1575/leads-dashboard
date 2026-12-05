// The fake call tracker over HTTP. It keeps each account apart, keyed by its API key, and changes only when called.
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { recordingFor } from './recording.ts'
import { makeAccount } from './seed.ts'
import type { AccountData, StoredCall } from './seed.ts'
import { sign } from './signature.ts'
import { noBreaks, signatureHeader } from './types.ts'
import type {
  AccountKeys,
  AddedCall,
  Breaks,
  Call,
  CallWebhook,
  Direction,
  NewAccount,
  NewCall,
  NewNumber,
  NewText,
  Text,
  TrackingNumber,
  WebhookResult,
} from './types.ts'

interface Account extends AccountData {
  keys: AccountKeys
  webhookUrl: string | null
  breaks: Breaks
  /** Calls the API no longer lists, as when a call tracker drops old history. */
  forgotten: Set<string>
}

class HttpError extends Error {
  readonly status: number
  readonly headers: Record<string, string>
  constructor(
    status: number,
    message: string,
    headers: Record<string, string> = {},
  ) {
    super(message)
    this.status = status
    this.headers = headers
  }
}

type Fields = Record<string, unknown>

function fields(body: unknown): Fields {
  if (typeof body !== 'object' || body === null || Array.isArray(body))
    throw new HttpError(400, 'the body is not a JSON object')
  return body as Fields
}

function text(body: Fields, name: string): string {
  const value = body[name]
  if (typeof value !== 'string' || value === '')
    throw new HttpError(400, `${name} is not a string`)
  return value
}

function optionalText(body: Fields, name: string): string | null {
  return body[name] === undefined || body[name] === null
    ? null
    : text(body, name)
}

function time(body: Fields, name: string): string {
  const value = new Date(text(body, name))
  if (Number.isNaN(value.getTime()))
    throw new HttpError(400, `${name} is not a time`)
  return value.toISOString()
}

function direction(body: Fields): Direction {
  const value = body['direction']
  if (value !== 'inbound' && value !== 'outbound')
    throw new HttpError(400, 'direction is not inbound or outbound')
  return value
}

function readNewAccount(body: Fields): NewAccount {
  return {
    seed: text(body, 'seed'),
    now: time(body, 'now'),
    webhookUrl: optionalText(body, 'webhookUrl'),
    ...(body['apiKey'] === undefined ? {} : { apiKey: text(body, 'apiKey') }),
    ...(body['webhookSecret'] === undefined
      ? {}
      : { webhookSecret: text(body, 'webhookSecret') }),
  }
}

function readNewCall(body: Fields): NewCall {
  const status = body['status']
  if (status !== 'answered' && status !== 'missed')
    throw new HttpError(400, 'status is not answered or missed')
  const duration = body['durationSeconds'] ?? (status === 'answered' ? 60 : 0)
  if (
    typeof duration !== 'number' ||
    !Number.isInteger(duration) ||
    duration < 0
  )
    throw new HttpError(400, 'durationSeconds is not a whole number')
  return {
    trackingNumber: text(body, 'trackingNumber'),
    customerNumber: text(body, 'customerNumber'),
    customerName: optionalText(body, 'customerName'),
    direction: direction(body),
    status,
    startedAt: time(body, 'startedAt'),
    durationSeconds: duration,
  }
}

function readNewText(body: Fields): NewText {
  return {
    trackingNumber: text(body, 'trackingNumber'),
    customerNumber: text(body, 'customerNumber'),
    customerName: optionalText(body, 'customerName'),
    direction: direction(body),
    body: text(body, 'body'),
    sentAt: time(body, 'sentAt'),
  }
}

function readNewNumber(body: Fields): NewNumber {
  const active = body['active'] ?? true
  if (typeof active !== 'boolean')
    throw new HttpError(400, 'active is not true or false')
  return {
    companyId: text(body, 'companyId'),
    number: text(body, 'number'),
    source: text(body, 'source'),
    active,
  }
}

function readBreaks(body: Fields, current: Breaks): Breaks {
  const next = { ...current }
  for (const name of Object.keys(noBreaks) as (keyof Breaks)[]) {
    const value = body[name]
    if (value === undefined) continue
    if (typeof value !== 'boolean')
      throw new HttpError(400, `${name} is not true or false`)
    next[name] = value
  }
  return next
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  const raw = Buffer.concat(chunks).toString('utf8')
  if (raw === '') return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'the body is not JSON')
  }
}

function send(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  response.writeHead(status, { 'content-type': 'application/json', ...headers })
  response.end(JSON.stringify(body))
}

export interface FakeCallTracker {
  url: string
  close: () => Promise<void>
}

/** Starts a fake call tracker with no accounts on the given port (0 picks a free one). */
export async function startFakeCallTracker(
  port = 0,
  host = '127.0.0.1',
): Promise<FakeCallTracker> {
  const accounts = new Map<string, Account>()

  const account = (key: string): Account => {
    const found = accounts.get(key)
    if (!found) throw new HttpError(404, 'no account has that API key')
    return found
  }

  /** The account a request to the API is for, refusing it as that account's switches say. */
  const caller = (request: IncomingMessage): Account => {
    const match = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')
    const found = match?.[1] ? accounts.get(match[1]) : undefined
    // Like many APIs, it names the key it refuses, so the app must mask it wherever it shows the message.
    if (!found || found.breaks.refuseKey)
      throw new HttpError(401, `the API key ${match?.[1] ?? ''} is refused`)
    if (found.breaks.rateLimit)
      throw new HttpError(429, 'too many requests', { 'retry-after': '60' })
    return found
  }

  const served = (origin: string, call: StoredCall): Call => {
    const { hasRecording, ...rest } = call
    return {
      ...rest,
      recordingUrl: hasRecording
        ? `${origin}/v1/calls/${call.id}/recording`
        : null,
    }
  }

  const sendWebhook = async (
    target: Account,
    call: Call,
  ): Promise<WebhookResult> => {
    if (!target.webhookUrl) return { sent: false, reason: 'no webhook address' }
    if (target.breaks.noWebhooks)
      return { sent: false, reason: 'webhooks switched off' }
    const payload: CallWebhook = { event: 'call.completed', call }
    const body = JSON.stringify(payload)
    const secret = target.breaks.wrongSecret
      ? `not-${target.keys.webhookSecret}`
      : target.keys.webhookSecret
    try {
      const response = await fetch(target.webhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [signatureHeader]: sign(secret, body),
        },
        body,
      })
      await response.arrayBuffer()
      return { sent: true, status: response.status }
    } catch (error) {
      return { sent: true, error: String(error) }
    }
  }

  const since = (url: URL): string => {
    const value = url.searchParams.get('since')
    if (value === null) return ''
    const at = new Date(value)
    if (Number.isNaN(at.getTime()))
      throw new HttpError(400, 'since is not a time')
    return at.toISOString()
  }

  const handle = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    const origin = `http://${request.headers.host ?? 'localhost'}`
    const url = new URL(request.url ?? '/', origin)
    const path = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    const route = `${request.method ?? 'GET'} /${path.map((part, i) => (i === 2 || i === 4 ? ':id' : part)).join('/')}`

    switch (route) {
      case 'POST /control/accounts': {
        const given = readNewAccount(fields(await readBody(request)))
        const keys: AccountKeys = {
          apiKey: given.apiKey ?? `key_${randomUUID()}`,
          webhookSecret: given.webhookSecret ?? `whsec_${randomUUID()}`,
        }
        if (accounts.has(keys.apiKey))
          throw new HttpError(409, 'an account has that API key')
        accounts.set(keys.apiKey, {
          ...makeAccount(given.seed, new Date(given.now)),
          keys,
          webhookUrl: given.webhookUrl ?? null,
          breaks: { ...noBreaks },
          forgotten: new Set(),
        })
        send(response, 201, keys)
        return
      }
      case 'POST /control/accounts/:id/calls': {
        const target = account(path[2] ?? '')
        const given = readNewCall(fields(await readBody(request)))
        const number = target.numbers.find(
          (n) => n.number === given.trackingNumber,
        )
        if (!number)
          throw new HttpError(400, 'the account has no such tracking number')
        const stored: StoredCall = {
          id: `ca_${String(target.calls.length + 1)}`,
          companyId: number.companyId,
          trackingNumber: given.trackingNumber,
          customerNumber: given.customerNumber,
          customerName: given.customerName ?? null,
          direction: given.direction,
          status: given.status,
          startedAt: given.startedAt,
          durationSeconds: given.durationSeconds ?? 0,
          hasRecording: given.status === 'answered',
        }
        target.calls.push(stored)
        const call = served(origin, stored)
        const added: AddedCall = {
          call,
          webhook: await sendWebhook(target, call),
        }
        send(response, 201, added)
        return
      }
      case 'POST /control/accounts/:id/texts': {
        const target = account(path[2] ?? '')
        const given = readNewText(fields(await readBody(request)))
        const number = target.numbers.find(
          (n) => n.number === given.trackingNumber,
        )
        if (!number)
          throw new HttpError(400, 'the account has no such tracking number')
        const added: Text = {
          id: `tx_${String(target.texts.length + 1)}`,
          companyId: number.companyId,
          trackingNumber: given.trackingNumber,
          customerNumber: given.customerNumber,
          customerName: given.customerName ?? null,
          direction: given.direction,
          body: given.body,
          sentAt: given.sentAt,
        }
        target.texts.push(added)
        send(response, 201, { text: added })
        return
      }
      case 'POST /control/accounts/:id/numbers': {
        const target = account(path[2] ?? '')
        const given = readNewNumber(fields(await readBody(request)))
        if (!target.companies.some((c) => c.id === given.companyId))
          throw new HttpError(400, 'the account has no such company')
        if (target.numbers.some((n) => n.number === given.number))
          throw new HttpError(409, 'the account already has that number')
        const added: TrackingNumber = {
          id: `tn_${String(target.numbers.length + 1)}`,
          companyId: given.companyId,
          number: given.number,
          source: given.source,
          active: given.active ?? true,
        }
        target.numbers.push(added)
        send(response, 201, { number: added })
        return
      }
      case 'DELETE /control/accounts/:id/calls/:id': {
        const target = account(path[2] ?? '')
        const id = path[4] ?? ''
        if (!target.calls.some((c) => c.id === id))
          throw new HttpError(404, 'the account has no such call')
        target.forgotten.add(id)
        send(response, 200, { forgotten: id })
        return
      }
      case 'PUT /control/accounts/:id/breaks': {
        const target = account(path[2] ?? '')
        target.breaks = readBreaks(
          fields(await readBody(request)),
          target.breaks,
        )
        send(response, 200, target.breaks)
        return
      }
      case 'GET /v1/companies':
        send(response, 200, { companies: caller(request).companies })
        return
      case 'GET /v1/numbers':
        send(response, 200, { numbers: caller(request).numbers })
        return
      case 'GET /v1/calls': {
        const from = since(url)
        const target = caller(request)
        const calls = target.calls
          .filter((call) => call.startedAt >= from)
          .filter((call) => !target.forgotten.has(call.id))
          .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
          .map((call) => served(origin, call))
        send(response, 200, { calls })
        return
      }
      case 'GET /v1/texts': {
        const from = since(url)
        const texts = caller(request)
          .texts.filter((sent) => sent.sentAt >= from)
          .sort((a, b) => a.sentAt.localeCompare(b.sentAt))
        send(response, 200, { texts })
        return
      }
      case 'GET /v1/calls/:id/recording': {
        const target = caller(request)
        const call = target.calls.find((c) => c.id === path[2])
        if (!call?.hasRecording)
          throw new HttpError(404, 'the call has no recording')
        if (target.breaks.recordingGone)
          throw new HttpError(410, 'the recording is gone')
        response.writeHead(200, { 'content-type': 'audio/wav' })
        response.end(recordingFor(call.id))
        return
      }
      default:
        throw new HttpError(404, `no route for ${route}`)
    }
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (error instanceof HttpError)
        send(response, error.status, { error: error.message }, error.headers)
      else send(response, 500, { error: String(error) })
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  const address = server.address() as AddressInfo
  return {
    url: `http://${host}:${String(address.port)}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections()
        server.close((error) => {
          if (error) reject(error)
          else resolve()
        })
      }),
  }
}
