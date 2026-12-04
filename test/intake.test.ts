// The intake end to end: the fake call tracker over HTTP, its webhooks into the
// app's webhook handler, and the app reading its API.

import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { PGlite } from '@electric-sql/pglite'

import { getApp } from '#/server/app'
import { createCallTracker } from '#/server/call-tracker'
import { openDatabase, schema } from '#/server/db/database'
import {
  deliveriesPage,
  deliveriesPerPage,
  keep,
} from '#/server/intake/deliveries'
import { deriveMessages, rebuildMessages } from '#/server/intake/messages'
import { pollOnce } from '#/server/intake/poll'
import { receiveWebhook } from '#/server/intake/webhook'
import { messagesOf } from '#/server/clients/clients'
import { unreadableTries } from '#/domain/recording'
import { recordingFor } from '../fake/call-tracker/recording.ts'
import { createFake } from '../fake/call-tracker/fake.ts'
import type { AddressInfo } from 'node:net'
import type { IncomingMessage, Server } from 'node:http'
import type { Fake } from '../fake/call-tracker/fake.ts'
import type { Database } from '#/server/db/database'

const secret = 'test-secret'
const apiKey = 'test-key'

// Starting Postgres and bringing it up to date takes most of a test's time, so
// it is done once, and each test gets a copy of that empty, migrated database.
let migrated: Database
beforeAll(async () => {
  migrated = await openDatabase('memory')
}, 30_000)

/** A fresh, empty database in memory, its tables up to date. */
async function freshDatabase(): Promise<Database> {
  const client = await migrated.$client.clone()
  if (!(client instanceof PGlite)) throw new Error('a copy of PGlite is PGlite')
  return drizzle({ client, schema })
}

/** Each recording the app holds, with the audio from the delivery it was copied into. */
async function recordings(
  db: Database,
): Promise<
  Array<{ callId: string; contentType: string | null; audio: Uint8Array }>
> {
  return db
    .select({
      callId: schema.recordings.callId,
      contentType: schema.deliveries.contentType,
      audio: schema.deliveries.body,
    })
    .from(schema.recordings)
    .innerJoin(
      schema.deliveries,
      eq(schema.deliveries.id, schema.recordings.deliveryId),
    )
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

/** The app's intake on a fresh database in memory, with the fake call tracker sending it webhooks. */
async function start(): Promise<{
  db: Database
  fake: Fake
  poll: () => Promise<void>
}> {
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
  })
  const callTracker = createCallTracker({
    baseUrl: await listen(createServer(fake.handle)),
    apiKey,
  })
  return {
    db,
    fake,
    poll: async () => {
      await pollOnce(db, callTracker)
    },
  }
}

const messageById = async (db: Database, id: string) =>
  db.select().from(schema.messages).where(eq(schema.messages.id, id))

describe('the intake', () => {
  test('a delayed API call replaces a webhook with a newer finish time', async () => {
    const { db, fake, poll } = await start()
    const changed = await fake.finishCall()
    const watermark = await fake.finishCall()
    const webhookFinish = Date.parse(changed.finishedAt)
    watermark.finishedAt = new Date(webhookFinish - 1000).toISOString()
    fake.world.calls.splice(fake.world.calls.indexOf(changed), 1)
    await poll()
    expect((await messageById(db, watermark.id))[0]?.channel).toBe('api')
    expect((await messageById(db, changed.id))[0]?.channel).toBe('webhook')

    changed.startedAt = new Date(webhookFinish - 3000).toISOString()
    changed.finishedAt = new Date(webhookFinish - 2000).toISOString()
    changed.durationSeconds = 1
    changed.contactName = 'Corrected by the API'
    fake.world.calls.push(changed)
    await poll()

    expect(await messageById(db, changed.id)).toMatchObject([
      { channel: 'api', contactName: 'Corrected by the API' },
    ])
  })

  test('an earlier webhook call uses the API version when it is listed late', async () => {
    const { db, fake, poll } = await start()
    const earlier = await fake.finishCall()
    const later = await fake.finishCall()
    later.finishedAt = new Date(
      Date.parse(earlier.finishedAt) + 1000,
    ).toISOString()
    fake.world.calls.splice(fake.world.calls.indexOf(earlier), 1)
    await poll()
    expect((await messageById(db, later.id))[0]?.channel).toBe('api')
    expect((await messageById(db, earlier.id))[0]?.channel).toBe('webhook')

    earlier.contactName = 'Name From The Delayed API'
    fake.world.calls.push(earlier)
    await poll()

    expect(await messageById(db, earlier.id)).toMatchObject([
      { channel: 'api', contactName: 'Name From The Delayed API' },
    ])
  })

  // Two databases on disk, each migrated from nothing: slower than one in
  // memory, the more so while every other test file runs alongside.
  test('startup projects a webhook that was stored before intake was interrupted', async () => {
    const { db, fake } = await start()
    const call = await fake.finishCall()
    const [webhook] = await db.select().from(schema.deliveries)
    if (webhook === undefined) throw new Error('the fake sent no webhook')

    const dataDir = await mkdtemp(join(tmpdir(), 'leads-review-'))
    const interrupted = await openDatabase(dataDir)
    await keep(interrupted, webhook)
    await interrupted.$client.close()

    vi.stubEnv('DATA_DIR', dataDir)
    vi.stubEnv('CALL_TRACKER_POLL_SECONDS', '0')
    try {
      const { db: reopened } = await getApp()
      try {
        expect(await messageById(reopened, call.id)).toHaveLength(1)
      } finally {
        await reopened.$client.close()
      }
    } finally {
      vi.unstubAllEnvs()
    }
  }, 30_000)

  test('reading the API keeps each answer as received and makes a Message of every call and text', async () => {
    const { db, fake, poll } = await start()
    await poll()

    const kept = await db.select().from(schema.deliveries)
    const requests = kept.map((d) => d.request)
    expect(requests).toContain('GET /v1/companies')
    expect(requests).toContain('GET /v1/numbers')
    expect(requests.some((r) => r.startsWith('GET /v1/calls'))).toBe(true)
    expect(requests.some((r) => r.startsWith('GET /v1/texts'))).toBe(true)
    expect(kept.every((d) => d.accepted && d.httpStatus === 200)).toBe(true)

    const [counts] = await db
      .select({
        calls: sql<number>`count(*) filter (where kind = 'call')::int`,
        texts: sql<number>`count(*) filter (where kind = 'text')::int`,
      })
      .from(schema.messages)
    expect(counts).toEqual({
      calls: fake.world.calls.length,
      texts: fake.world.texts.length,
    })
  })

  test('a call that arrives by webhook and again by API is one Message, shown as the API describes it', async () => {
    const { db, fake, poll } = await start()
    await poll()
    const call = await fake.finishCall()
    expect(fake.webhooksSent.at(-1)).toEqual({ callId: call.id, status: 200 })

    const fromWebhook = await messageById(db, call.id)
    expect(fromWebhook).toHaveLength(1)
    expect(fromWebhook[0]?.channel).toBe('webhook')

    // The call tracker's own record of the call has since changed.
    const listed = fake.world.calls.find((c) => c.id === call.id)
    if (listed === undefined) throw new Error('the fake lost the call')
    listed.contactName = 'Name From The API'
    await poll()

    const shown = await messageById(db, call.id)
    expect(shown).toHaveLength(1)
    expect(shown[0]?.channel).toBe('api')
    expect(shown[0]?.contactName).toBe('Name From The API')

    // A webhook sent again later doesn't replace the API's version.
    await rebuildMessages(db)
    expect((await messageById(db, call.id))[0]?.contactName).toBe(
      'Name From The API',
    )
  })

  test('a call taken in by webhook and by API at the same moment is one Message, shown as the API describes it', async () => {
    const db = await freshDatabase()
    const fake = createFake({
      seed: 1,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
    })
    const call = fake.world.calls[0]
    if (call === undefined) throw new Error('the fake has no calls')
    const json = (value: unknown) =>
      new TextEncoder().encode(JSON.stringify(value))
    const webhook = await keep(db, {
      channel: 'webhook',
      accepted: true,
      request: 'POST /api/webhooks/call-tracker',
      body: json({ type: 'call.finished', call }),
    })
    const api = await keep(db, {
      channel: 'api',
      accepted: true,
      request: 'GET /v1/calls',
      body: json({
        data: [{ ...call, contactName: 'Name From The API' }],
        page: 1,
        hasMore: false,
      }),
    })
    await Promise.all([deriveMessages(db, webhook), deriveMessages(db, api)])

    const shown = await messageById(db, call.id)
    expect(shown).toHaveLength(1)
    expect(shown[0]).toMatchObject({
      channel: 'api',
      contactName: 'Name From The API',
    })
  })

  test('a webhook with a wrong signature is kept as refused and makes no Message', async () => {
    const { db, fake } = await start()
    fake.switches.wrongSigningSecret = true
    const call = await fake.finishCall()
    expect(fake.webhooksSent.at(-1)).toEqual({ callId: call.id, status: 401 })

    const kept = await db.select().from(schema.deliveries)
    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      channel: 'webhook',
      accepted: false,
      refusal: 'The signature does not match',
    })
    expect(new TextDecoder().decode(kept[0]?.body)).toContain(call.id)
    expect(await messageById(db, call.id)).toEqual([])

    await rebuildMessages(db)
    expect(await messageById(db, call.id)).toEqual([])
  })

  test('a webhook is kept byte for byte, and its signature checked on those bytes', async () => {
    const db = await freshDatabase()
    // A byte-order mark is dropped by reading the body as text.
    const bytes = new TextEncoder().encode('﻿{}')
    const signature = `sha256=${createHmac('sha256', secret).update(bytes).digest('hex')}`
    const answer = await receiveWebhook(
      db,
      secret,
      new Request('http://app/api/webhooks/call-tracker', {
        method: 'POST',
        headers: { 'x-call-tracker-signature': signature },
        body: bytes,
      }),
    )
    expect(answer.status).toBe(200)
    const [kept] = await db.select().from(schema.deliveries)
    expect(kept?.accepted).toBe(true)
    expect(Array.from(kept?.body ?? [])).toEqual(Array.from(bytes))
  })

  test('an API answer kept before a page of newer webhooks is reached on the next older page', async () => {
    const db = await freshDatabase()
    const answer = await keep(db, {
      channel: 'api',
      request: 'GET /v1/calls?page=1',
      httpStatus: 200,
      signature: null,
      body: '{"data":[]}',
      accepted: true,
    })
    for (let i = 0; i < deliveriesPerPage + 1; i += 1)
      await keep(db, {
        channel: 'webhook',
        request: 'POST /api/webhooks/call-tracker',
        signature: null,
        body: '{}',
        accepted: false,
        refusal: 'The signature does not match',
      })

    const newest = await deliveriesPage(db)
    expect(newest.deliveries).toHaveLength(deliveriesPerPage)
    expect(newest.deliveries.map((d) => d.id)).not.toContain(answer.id)
    expect(newest.older).not.toBeNull()

    const older = await deliveriesPage(db, newest.older ?? undefined)
    expect(older.deliveries.map((d) => d.request)).toEqual([
      'POST /api/webhooks/call-tracker',
      'GET /v1/calls?page=1',
    ])
    expect(older.older).toBeNull()
  })

  test('the database refuses to change or delete a stored delivery', async () => {
    const { db, fake } = await start()
    await fake.finishCall()
    const [before] = await db.select().from(schema.deliveries)
    if (before === undefined) throw new Error('nothing was kept')

    await expect(
      db
        .update(schema.deliveries)
        .set({ body: new TextEncoder().encode('{}') })
        .where(eq(schema.deliveries.id, before.id)),
    ).rejects.toThrow()
    await expect(
      db.delete(schema.deliveries).where(eq(schema.deliveries.id, before.id)),
    ).rejects.toThrow()
    await expect(db.execute(sql`truncate deliveries cascade`)).rejects.toThrow()

    expect(await db.select().from(schema.deliveries)).toEqual([before])
  })

  test('when the call tracker no longer lists a call the app already has, the app still has it', async () => {
    const { db, fake, poll } = await start()
    await poll()
    const gone = fake.world.calls.splice(0, 1)[0]
    if (gone === undefined) throw new Error('the fake has no calls')
    await fake.finishCall()
    await poll()
    await rebuildMessages(db)

    const kept = await messageById(db, gone.id)
    expect(kept).toHaveLength(1)
    expect(kept[0]?.contactNumber).toBe(gone.contactNumber)
  })

  test('a text sent at the same moment as the last one read is picked up by the next read', async () => {
    const db = await freshDatabase()
    const fake = createFake({
      seed: 1,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
      clock: () => new Date('2026-12-01T00:00:00.000Z'),
    })
    fake.world.calls.length = 0
    fake.world.texts.length = 0
    const callTracker = createCallTracker({
      baseUrl: await listen(createServer(fake.handle)),
      apiKey,
    })
    const first = fake.sendText()
    await pollOnce(db, callTracker)
    const next = fake.sendText()
    expect(next.sentAt).toBe(first.sentAt)
    await pollOnce(db, callTracker)

    const ids = (await db.select().from(schema.messages)).map((m) => m.id)
    expect(ids.sort()).toEqual([first.id, next.id].sort())
  })

  test('each recording is copied into the app, byte for byte', async () => {
    const { db, fake, poll } = await start()
    await poll()
    const recorded = fake.world.calls.filter((c) => c.hasRecording)
    const copies = await recordings(db)
    expect(copies.map((r) => r.callId).sort()).toEqual(
      recorded.map((c) => c.id).sort(),
    )
    for (const copy of copies) {
      expect(copy.contentType).toBe('audio/wav')
      expect(Buffer.from(copy.audio).equals(recordingFor(copy.callId))).toBe(
        true,
      )
    }
  })

  test('a recording the call tracker no longer has is asked for once, and its call says it is gone', async () => {
    const { db, fake, poll } = await start()
    fake.switches.recordingGone = true
    await poll()
    const recorded = fake.world.calls.filter((c) => c.hasRecording)
    const asked = async () =>
      (await db.select().from(schema.deliveries)).filter((d) =>
        d.request.startsWith('GET /v1/recordings/'),
      )
    const first = await asked()
    expect(first.map((d) => d.request).sort()).toEqual(
      recorded.map((c) => `GET /v1/recordings/${c.id}`).sort(),
    )
    expect(first.every((d) => !d.accepted && d.httpStatus === 404)).toBe(true)
    expect(await recordings(db)).toEqual([])

    await poll()
    expect(await asked()).toHaveLength(first.length)
    const { messages } = await messagesOf(db, 'unassigned', { limit: 10_000 })
    const states = new Set(
      messages.filter((m) => m.kind === 'call').map((m) => m.recording),
    )
    expect(
      messages
        .filter((m) => recorded.some((c) => c.id === m.id))
        .every((m) => m.recording === 'gone'),
    ).toBe(true)
    expect(states).toEqual(new Set(['gone', 'none']))
  })

  test('a recording refused while the API as a whole is refusing is asked for again, and copied once it answers', async () => {
    const db = await freshDatabase()
    const fake = createFake({
      seed: 7,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
    })
    const real = createCallTracker({
      baseUrl: await listen(createServer(fake.handle)),
      apiKey,
    })
    let limited = true
    const callTracker = {
      ...real,
      recording: async (callId: string) =>
        limited
          ? {
              ...(await real.recording(callId)),
              status: 429,
              contentType: 'application/json',
              bytes: new TextEncoder().encode('{"error":"slow down"}'),
            }
          : real.recording(callId),
    }
    for (let i = 0; i < 4; i += 1) await pollOnce(db, callTracker)
    const recorded = fake.world.calls.filter((c) => c.hasRecording)
    const { messages } = await messagesOf(db, 'unassigned', { limit: 10_000 })
    expect(
      messages
        .filter((m) => recorded.some((c) => c.id === m.id))
        .every((m) => m.recording === 'waiting'),
    ).toBe(true)

    limited = false
    await pollOnce(db, callTracker)
    expect(await recordings(db)).toHaveLength(recorded.length)
    const after = await messagesOf(db, 'unassigned', { limit: 10_000 })
    expect(
      after.messages
        .filter((m) => recorded.some((c) => c.id === m.id))
        .every((m) => m.recording === 'copied'),
    ).toBe(true)
  })

  test('a recording answered with something that is not audio is asked for a few times, then no more', async () => {
    const db = await freshDatabase()
    const fake = createFake({
      seed: 7,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
    })
    const real = createCallTracker({
      baseUrl: await listen(createServer(fake.handle)),
      apiKey,
    })
    const callTracker = {
      ...real,
      recording: async (callId: string) => ({
        ...(await real.recording(callId)),
        contentType: 'text/html',
      }),
    }
    for (let i = 0; i < unreadableTries + 2; i += 1)
      await pollOnce(db, callTracker)
    const recorded = fake.world.calls.filter((c) => c.hasRecording)
    const asked = (await db.select().from(schema.deliveries)).filter((d) =>
      d.request.startsWith('GET /v1/recordings/'),
    )
    expect(asked).toHaveLength(recorded.length * unreadableTries)
  })

  test('a recording already received is kept when the copy was cut short, even once the API no longer has it', async () => {
    const { db, fake, poll } = await start()
    await db.execute(sql`create function cut_short() returns trigger language plpgsql as $$
      begin raise exception 'the copy was cut short'; end;
    $$`)
    await db.execute(
      sql`create trigger cut_short before insert on recordings for each row execute function cut_short()`,
    )
    await expect(poll()).rejects.toThrow()
    const [received] = (await db.select().from(schema.deliveries)).filter(
      (d) => d.request.startsWith('GET /v1/recordings/') && d.accepted,
    )
    if (received === undefined) throw new Error('no recording was received')

    await db.execute(sql`drop trigger cut_short on recordings`)
    fake.switches.recordingGone = true
    await poll()

    const copies = await recordings(db)
    expect(copies).toHaveLength(1)
    const [copy] = copies
    if (copy === undefined) throw new Error('the received recording was lost')
    expect(received.request).toBe(`GET /v1/recordings/${copy.callId}`)
    expect(copy.contentType).toBe('audio/wav')
    expect(Buffer.from(copy.audio).equals(recordingFor(copy.callId))).toBe(true)
  })

  test('an answer to a recording that is not audio is kept as refused, and makes no recording', async () => {
    const db = await freshDatabase()
    const fake = createFake({
      seed: 7,
      apiKey,
      webhookUrl: null,
      webhookSecret: secret,
    })
    const real = createCallTracker({
      baseUrl: await listen(createServer(fake.handle)),
      apiKey,
    })
    await pollOnce(db, {
      ...real,
      recording: async (callId) => ({
        ...(await real.recording(callId)),
        contentType: 'text/html',
      }),
    })
    const asked = (await db.select().from(schema.deliveries)).filter((d) =>
      d.request.startsWith('GET /v1/recordings/'),
    )
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.every((d) => !d.accepted && d.httpStatus === 200)).toBe(true)
    expect(await recordings(db)).toEqual([])
  })

  test('an answer the API refuses is kept as refused, and reading again later picks up where it left off', async () => {
    const { db, fake, poll } = await start()
    fake.switches.rateLimit = true
    await poll()
    const refused = await db.select().from(schema.deliveries)
    expect(refused.length).toBeGreaterThan(0)
    expect(refused.every((d) => !d.accepted && d.httpStatus === 429)).toBe(true)
    expect(await db.select().from(schema.messages)).toEqual([])

    fake.switches.rateLimit = false
    await poll()
    const [counts] = await db
      .select({ all: sql<number>`count(*)::int` })
      .from(schema.messages)
    expect(counts?.all).toBe(fake.world.calls.length + fake.world.texts.length)
  })
})
