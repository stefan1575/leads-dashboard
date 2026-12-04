// A test's own fake call tracker, accounts on it, and a webhook address that keeps what it gets.
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createAccount } from '../../src/fakes/call-tracker/control.ts'
import { startFakeCallTracker } from '../../src/fakes/call-tracker/server.ts'
import { signatureHeader } from '../../src/fakes/call-tracker/types.ts'
import type {
  Call,
  Company,
  Text,
  TrackingNumber,
} from '../../src/fakes/call-tracker/types.ts'

/** Registers work to run when the test ends, as vitest's test context gives it. */
export type OnFinished = (cleanup: () => Promise<void>) => void

/** A fake call tracker only this test talks to, closed when the test ends. */
export async function newFake(onFinished: OnFinished): Promise<string> {
  const fake = await startFakeCallTracker()
  onFinished(fake.close)
  return fake.url
}

export interface FakeAccount {
  fake: string
  apiKey: string
  webhookSecret: string
  /** A GET to the fake's API with this account's key. */
  get: (path: string) => Promise<Response>
  companies: () => Promise<Company[]>
  numbers: () => Promise<TrackingNumber[]>
  calls: () => Promise<Call[]>
  texts: () => Promise<Text[]>
}

export async function newFakeAccount(
  fake: string,
  options: { seed?: string; now?: Date; webhookUrl?: string } = {},
): Promise<FakeAccount> {
  const keys = await createAccount(fake, {
    seed: options.seed ?? randomUUID(),
    now: (options.now ?? new Date('2026-11-30T12:00:00Z')).toISOString(),
    webhookUrl: options.webhookUrl ?? null,
  })
  const get = (path: string): Promise<Response> =>
    fetch(`${fake}${path}`, {
      headers: { authorization: `Bearer ${keys.apiKey}` },
    })
  async function list<T>(name: string): Promise<T[]> {
    const response = await get(`/v1/${name}`)
    if (!response.ok)
      throw new Error(`/v1/${name} answered ${String(response.status)}`)
    const body = (await response.json()) as Record<string, T[]>
    return body[name] ?? []
  }
  return {
    fake,
    ...keys,
    get,
    companies: () => list('companies'),
    numbers: () => list('numbers'),
    calls: () => list('calls'),
    texts: () => list('texts'),
  }
}

export interface ReceivedWebhook {
  body: string
  signature: string | undefined
}

export interface SignedWebhook {
  body: string
  signature: string
}

export interface WebhookAddress {
  url: string
  received: ReceivedWebhook[]
  /** The one webhook this address got, which must carry a signature; throws on none, several or unsigned. */
  onlySigned: () => SignedWebhook
}

/** An address that answers 200 to every POST and keeps each one, closed when the test ends. */
export async function newWebhookAddress(
  onFinished: OnFinished,
): Promise<WebhookAddress> {
  const received: ReceivedWebhook[] = []
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      const signature = request.headers[signatureHeader]
      received.push({
        body: Buffer.concat(chunks).toString('utf8'),
        signature: Array.isArray(signature) ? signature[0] : signature,
      })
      response.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  onFinished(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => {
          resolve()
        })
      }),
  )
  const { port } = server.address() as AddressInfo
  const onlySigned = (): SignedWebhook => {
    if (received.length !== 1)
      throw new Error(
        `expected exactly one webhook, got ${String(received.length)}`,
      )
    const [only] = received
    if (!only?.signature) throw new Error('the webhook had no signature')
    return { body: only.body, signature: only.signature }
  }
  return {
    url: `http://127.0.0.1:${String(port)}/webhook`,
    received,
    onlySigned,
  }
}
