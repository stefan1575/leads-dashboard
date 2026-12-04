// A test's own agency, connected to its own fake call tracker account, and its staff.
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Db } from '../../src/lib/db.ts'
import { secretDb } from '../../src/server/db.ts'
import { receiveWebhook } from '../../src/server/intake/webhook.ts'
import { newFake, newFakeAccount } from './fake-call-tracker.ts'
import type { FakeAccount, OnFinished } from './fake-call-tracker.ts'
import { newUser } from './users.ts'
import type { TestUser } from './users.ts'

export interface TestAgency {
  id: string
  connectionId: string
  /** The fake call tracker account the agency's connection reads. */
  account: FakeAccount
  /** The secret-key client the webhook and the read use. */
  admin: Db
}

/** The path the app serves a connection's webhook on. */
export const webhookPath = (connectionId: string): string =>
  `/api/webhooks/call-tracker/${connectionId}`

/**
 * A new agency with one connection to a new account on a fake of its own. When `app` is given, the
 * account sends its webhooks to that app's address for the connection.
 */
export async function newAgency(
  onFinished: OnFinished,
  options: { app?: string; now?: Date; seed?: string } = {},
): Promise<TestAgency> {
  const admin = secretDb()
  const connectionId = randomUUID()
  const account = await newFakeAccount(await newFake(onFinished), {
    ...(options.now ? { now: options.now } : {}),
    ...(options.seed ? { seed: options.seed } : {}),
    ...(options.app
      ? { webhookUrl: options.app + webhookPath(connectionId) }
      : {}),
  })
  const agency = await admin
    .from('agencies')
    .insert({ name: `Test Agency ${randomUUID().slice(0, 8)}` })
    .select('id')
    .single()
  if (agency.error) throw new Error(agency.error.message)
  const connection = await admin.from('call_tracker_connections').insert({
    id: connectionId,
    agency_id: agency.data.id,
    api_url: account.fake,
    api_key: account.apiKey,
    webhook_secret: account.webhookSecret,
  })
  if (connection.error) throw new Error(connection.error.message)
  return { id: agency.data.id, connectionId, account, admin }
}

/** An agency with a connection that points nowhere, for a test that needs its rows but no call tracker. */
export async function newAgencyWithoutFake(): Promise<{
  id: string
  connectionId: string
  admin: Db
}> {
  const admin = secretDb()
  const agency = await admin
    .from('agencies')
    .insert({ name: `Test Agency ${randomUUID().slice(0, 8)}` })
    .select('id')
    .single()
  if (agency.error) throw new Error(agency.error.message)
  const connection = await admin
    .from('call_tracker_connections')
    .insert({
      agency_id: agency.data.id,
      api_url: 'http://call-tracker.invalid',
      api_key: randomUUID(),
      webhook_secret: randomUUID(),
    })
    .select('id')
    .single()
  if (connection.error) throw new Error(connection.error.message)
  return { id: agency.data.id, connectionId: connection.data.id, admin }
}

/** A new user who is staff of the agency, signed in so row level security applies. */
export async function newStaff(agencyId: string): Promise<TestUser> {
  const user = await newUser()
  const { data, error } = await user.db.auth.getUser()
  if (error) throw new Error(error.message)
  const added = await secretDb()
    .from('staff')
    .insert({ user_id: data.user.id, agency_id: agencyId })
  if (added.error) throw new Error(added.error.message)
  return user
}

/**
 * The app's webhook, served at `now` by the same function the app's route calls, on an address only
 * this test uses; closed when the test ends.
 */
export async function newAppWebhook(
  onFinished: OnFinished,
  now: Date,
): Promise<string> {
  const server = createServer((incoming, outgoing) => {
    const chunks: Buffer[] = []
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk))
    incoming.on('end', () => {
      const url = new URL(incoming.url ?? '/', 'http://127.0.0.1')
      const headers = new Headers()
      for (const [name, value] of Object.entries(incoming.headers))
        if (typeof value === 'string') headers.set(name, value)
      const request = new Request(url, {
        method: incoming.method ?? 'POST',
        headers,
        body: Buffer.concat(chunks),
      })
      const connectionId = url.pathname.split('/').at(-1) ?? ''
      receiveWebhook(secretDb(), connectionId, request, now)
        .then(async (response) => {
          outgoing.writeHead(response.status, {
            'content-type': 'application/json',
          })
          outgoing.end(await response.text())
        })
        .catch((error: unknown) => {
          outgoing.writeHead(500)
          outgoing.end(String(error))
        })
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
  return `http://127.0.0.1:${String(port)}`
}
