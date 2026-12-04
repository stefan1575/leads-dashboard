// Health end to end: the fake call tracker over HTTP, its webhooks into the
// app's webhook handler, and the checks, with each of the fake's switches.

import { createServer } from 'node:http'
import { afterEach, beforeAll, describe, expect, test } from 'vitest'
import { drizzle } from 'drizzle-orm/pglite'
import { PGlite } from '@electric-sql/pglite'

import { createCallTracker } from '#/server/call-tracker'
import { openDatabase, schema } from '#/server/db/database'
import { checkHealth, healthFailing, readHealth } from '#/server/health/health'
import { receiveWebhook } from '#/server/intake/webhook'
import { apiChain, healthParts, webhookChain } from '#/domain/health'
import { createFake, switchNames } from '../fake/call-tracker/fake.ts'
import type { AddressInfo } from 'node:net'
import type { IncomingMessage, Server } from 'node:http'
import type { HealthPart, HealthStatus } from '#/domain/health'
import type { SwitchName } from '../fake/call-tracker/fake.ts'
import type { Database } from '#/server/db/database'

const secret = 'test-webhook-secret'
const apiKey = 'test-api-key-1234'

let migrated: Database
beforeAll(async () => {
  migrated = await openDatabase('memory')
}, 30_000)

async function freshDatabase(): Promise<Database> {
  const client = await migrated.$client.clone()
  if (!(client instanceof PGlite)) throw new Error('a copy of PGlite is PGlite')
  return drizzle({ client, schema })
}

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

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Array<Buffer> = []
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** The app on a fresh database, the fake sending it webhooks, and a way to make a call and check. */
async function start() {
  const db = await freshDatabase()
  const webhookUrl = await listen(
    createServer((request, response) => {
      void (async () => {
        const headers = new Headers()
        for (const [name, value] of Object.entries(request.headers)) {
          if (typeof value === 'string') headers.set(name, value)
        }
        const answer = await receiveWebhook(
          db,
          secret,
          new Request(`http://app${request.url ?? '/'}`, {
            method: request.method ?? 'POST',
            headers,
            body: await readBody(request),
          }),
        )
        response.writeHead(answer.status)
        response.end(await answer.text())
      })()
    }),
  )
  const fake = createFake({
    seed: 1,
    apiKey,
    webhookUrl: `${webhookUrl}/api/webhooks/call-tracker`,
    webhookSecret: secret,
    // Each check is about the calls made in the test, so the first one copies
    // no history: 48 recordings that took most of a test's time, and past its
    // timeout when the machine was busy.
    history: false,
  })
  const callTracker = createCallTracker({
    baseUrl: await listen(createServer(fake.handle)),
    apiKey,
  })
  /** A new call with a recording finishes, then the checks run. */
  const callThenCheck = async (): Promise<void> => {
    while (!(await fake.finishCall()).hasRecording) {
      // A call with a recording, so its download is tried.
    }
    await checkHealth(db, callTracker, {
      secrets: [apiKey, secret],
      webhookGraceSeconds: 0,
      now: () => new Date(),
    })
  }
  const statuses = async (): Promise<Record<HealthPart, HealthStatus | null>> =>
    Object.fromEntries(
      (await readHealth(db)).parts.map(({ part, state }) => [
        part,
        state?.status ?? null,
      ]),
    ) as Record<HealthPart, HealthStatus | null>
  return { db, fake, callThenCheck, statuses }
}

const allOk = Object.fromEntries(
  healthParts.map((part) => [part, 'ok']),
) as Record<HealthPart, HealthStatus>

/** The part each switch breaks. */
const breaks: Record<SwitchName, HealthPart> = {
  dropConnections: 'reach',
  refuseApiKey: 'apiKey',
  rateLimit: 'rateLimit',
  serverError: 'timedRead',
  recordingGone: 'recordings',
  noWebhooks: 'webhook',
  wrongSigningSecret: 'refused',
}

/** What every part shows when `broken` fails: those after it in its request are not reached. */
function expected(broken: HealthPart): Record<HealthPart, HealthStatus> {
  const chain: ReadonlyArray<HealthPart> = (
    apiChain as ReadonlyArray<HealthPart>
  ).includes(broken)
    ? apiChain
    : webhookChain
  const at = chain.indexOf(broken)
  return {
    ...allOk,
    [broken]: 'failing',
    ...Object.fromEntries(
      chain.slice(at + 1).map((part) => [part, 'notReached']),
    ),
  }
}

describe('Health', () => {
  test('with the fake healthy, every part is OK and nothing shows the red mark', async () => {
    const { db, callThenCheck, statuses } = await start()
    await callThenCheck()
    expect(await statuses()).toEqual(allOk)
    expect(await healthFailing(db)).toBe(false)
    expect((await readHealth(db)).changes).toEqual([])
  })

  test.each(switchNames)(
    '%s turns its own part red, the ones after it not reached, and back to OK',
    async (name) => {
      const { db, fake, callThenCheck, statuses } = await start()
      await callThenCheck()

      fake.switches[name] = true
      await callThenCheck()
      expect(await statuses()).toEqual(expected(breaks[name]))
      expect(await healthFailing(db)).toBe(true)
      const { parts } = await readHealth(db)
      const broken = parts.find((p) => p.part === breaks[name])?.state
      expect(broken?.since).not.toBeNull()
      expect(broken?.message).not.toBe('')

      fake.switches[name] = false
      await callThenCheck()
      expect(await statuses()).toEqual(allOk)
      expect(await healthFailing(db)).toBe(false)

      // The failure that healed is still in Recent changes, newest first.
      const changes = (await readHealth(db)).changes.filter(
        (c) => c.part === breaks[name],
      )
      expect(changes.map((c) => [c.from, c.to])).toEqual([
        ['failing', 'ok'],
        ['ok', 'failing'],
      ])
    },
  )

  test('a webhook call the API has no record of is about that call, not the timed read', async () => {
    const { fake, callThenCheck, statuses } = await start()
    let call = await fake.finishCall()
    while (call.hasRecording) call = await fake.finishCall()
    // The API knows it by another id now, and answers 404 when asked for it by this one.
    call.id = `renamed-${call.id}`
    await callThenCheck()
    expect(await statuses()).toEqual(allOk)
  })

  test('a part failing for several checks keeps the time it started failing', async () => {
    const { db, fake, callThenCheck } = await start()
    fake.switches.rateLimit = true
    await callThenCheck()
    const since = async () =>
      (await readHealth(db)).parts.find((p) => p.part === 'rateLimit')?.state
        ?.since
    const first = await since()
    await callThenCheck()
    expect(await since()).toEqual(first)
  })

  test('no secret is kept in full, though the call tracker says the key back', async () => {
    const { db, fake, callThenCheck } = await start()
    fake.switches.refuseApiKey = true
    await callThenCheck()
    const { parts, changes } = await readHealth(db)
    const shown = JSON.stringify({ parts, changes })
    expect(shown).toContain('Invalid API key: test••••')
    expect(shown).not.toContain(apiKey)
    expect(shown).not.toContain(secret)
  })
})

test('keeps every status change available', async () => {
  const { db } = await start()
  await db.insert(schema.healthChanges).values(
    Array.from({ length: 101 }, (_, i) => ({
      part: 'apiKey' as const,
      at: new Date(i * 1000),
      from: i % 2 === 0 ? ('ok' as const) : ('failing' as const),
      to: i % 2 === 0 ? ('failing' as const) : ('ok' as const),
      message: '',
    })),
  )
  const { changes } = await readHealth(db)
  expect(changes).toHaveLength(101)
  expect(changes.at(-1)?.at).toEqual(new Date(0))
})

test('locates a dropped recording connection', async () => {
  const { db, fake, statuses } = await start()
  while (!(await fake.finishCall()).hasRecording) {
    // Make sure the timed read has a recording to fetch.
  }
  const baseUrl = await listen(
    createServer((req, res) => {
      if (req.url?.startsWith('/v1/recordings/')) {
        req.socket.destroy()
        return
      }
      fake.handle(req, res)
    }),
  )
  await checkHealth(db, createCallTracker({ baseUrl, apiKey }), {
    secrets: [apiKey, secret],
    webhookGraceSeconds: 60,
    now: () => new Date(),
  })
  expect(await statuses()).toEqual(expected('recordings'))
})

test('reports a refused download even when another recording succeeds', async () => {
  const { db, fake, statuses } = await start()
  for (let recorded = 0; recorded < 2;) {
    // Two recordings to fetch: one refused, the other not.
    if ((await fake.finishCall()).hasRecording) recorded++
  }
  let blockedUrl: string | undefined
  let otherDownloads = 0
  const baseUrl = await listen(
    createServer((req, res) => {
      if (req.url?.startsWith('/v1/recordings/')) {
        blockedUrl ??= req.url
        if (req.url === blockedUrl) {
          res.writeHead(503)
          res.end('Recording storage is unavailable')
          return
        }
        otherDownloads++
      }
      fake.handle(req, res)
    }),
  )
  await checkHealth(db, createCallTracker({ baseUrl, apiKey }), {
    secrets: [apiKey, secret],
    webhookGraceSeconds: 60,
    now: () => new Date(),
  })
  expect(blockedUrl).toBeDefined()
  expect(otherDownloads).toBeGreaterThan(0)
  expect((await statuses()).recordings).toBe('failing')
})

test('keeps the first API failure when a later request drops', async () => {
  const { db, fake, statuses } = await start()
  const baseUrl = await listen(
    createServer((req, res) => {
      if (req.url?.startsWith('/v1/companies')) {
        res.writeHead(429)
        res.end('Rate limit exceeded')
        return
      }
      if (req.url?.startsWith('/v1/numbers')) {
        req.socket.destroy()
        return
      }
      fake.handle(req, res)
    }),
  )
  await checkHealth(db, createCallTracker({ baseUrl, apiKey }), {
    secrets: [apiKey, secret],
    webhookGraceSeconds: 60,
    now: () => new Date(),
  })
  expect(await statuses()).toEqual(expected('rateLimit'))
  const rateLimit = (await readHealth(db)).parts.find(
    ({ part }) => part === 'rateLimit',
  )
  expect(rateLimit?.state?.message).toContain('Rate limit exceeded')
})
