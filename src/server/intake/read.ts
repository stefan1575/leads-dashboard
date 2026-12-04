// One read of a connection's call tracker API: its companies, numbers, calls and texts since the last
// read, and the recordings the app doesn't have yet. Each answer is stored as received.
import type { DeliveryKind } from '../../domain/delivery.ts'
import type { Db } from '../../lib/db.ts'
import {
  readCalls,
  readCompanies,
  readNumbers,
  readRecording,
  readTexts,
} from '../call-tracker/client.ts'
import type { Answer } from '../call-tracker/client.ts'
import { findConnection, take } from './deliveries.ts'
import type { Connection } from './deliveries.ts'

/** A recording that answered one of these won't come back, so it isn't asked for again. */
const gone = [404, 410]

function refusal(answer: Answer): string | null {
  if (answer.unreachable !== null) return `unreachable: ${answer.unreachable}`
  if (answer.status !== 200) return `answered ${String(answer.status)}`
  return null
}

async function keep(
  db: Db,
  connection: Connection,
  now: Date,
  kind: DeliveryKind,
  answer: Answer,
  about: string | null = null,
): Promise<void> {
  await take(db, {
    connection,
    receivedAt: now,
    channel: 'api',
    kind,
    about,
    request: answer.request,
    status: answer.status,
    contentType: answer.contentType,
    signature: null,
    body: answer.body,
    refusedBecause: refusal(answer),
  })
}

/** Where the last read of calls or texts got to: the newest one the API has given. Items at that time are read again. */
async function since(
  db: Db,
  connection: Connection,
  kind: 'call' | 'text',
): Promise<string | null> {
  const { data, error } = await db
    .from('messages')
    .select('at')
    .eq('connection_id', connection.id)
    .eq('kind', kind)
    .eq('from_channel', 'api')
    .order('at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data && new Date(data.at).toISOString()
}

/** Calls with a recording the app has no copy of yet, leaving out any the call tracker said is gone. */
async function recordingsWanted(
  db: Db,
  connection: Connection,
): Promise<{ trackerId: string; url: string }[]> {
  const { data, error } = await db
    .from('messages')
    .select('tracker_id, recording_url')
    .eq('connection_id', connection.id)
    .eq('kind', 'call')
    .not('recording_url', 'is', null)
  if (error) throw new Error(error.message)
  const { data: tried, error: triedError } = await db
    .from('deliveries')
    .select('about, accepted, status')
    .eq('connection_id', connection.id)
    .eq('kind', 'recording')
  if (triedError) throw new Error(triedError.message)
  const skip = new Set(
    tried
      .filter(
        (d) => d.accepted || (d.status !== null && gone.includes(d.status)),
      )
      .map((d) => d.about),
  )
  return data.flatMap((row) =>
    row.recording_url && !skip.has(row.tracker_id)
      ? [{ trackerId: row.tracker_id, url: row.recording_url }]
      : [],
  )
}

/** Reads one connection's call tracker once, as at `now`. */
export async function readConnection(
  db: Db,
  connectionId: string,
  now: Date,
): Promise<void> {
  const connection = await findConnection(db, connectionId)
  if (!connection) throw new Error(`no connection ${connectionId}`)
  await keep(db, connection, now, 'companies', await readCompanies(connection))
  await keep(db, connection, now, 'numbers', await readNumbers(connection))
  const callsSince = await since(db, connection, 'call')
  await keep(
    db,
    connection,
    now,
    'calls',
    await readCalls(connection, callsSince),
  )
  const textsSince = await since(db, connection, 'text')
  await keep(
    db,
    connection,
    now,
    'texts',
    await readTexts(connection, textsSince),
  )
  const wanted = await recordingsWanted(db, connection)
  // A few at a time, so a long history of recordings is copied quickly without flooding the call tracker.
  const workers = Array.from({ length: 4 }, async () => {
    for (let next = wanted.shift(); next; next = wanted.shift()) {
      const answer = readRecording(connection, next.url)
      if (answer)
        await keep(
          db,
          connection,
          now,
          'recording',
          await answer,
          next.trackerId,
        )
    }
  })
  await Promise.all(workers)
}

/** Reads every connection once, as at `now`. One that fails doesn't stop the others. */
export async function readAll(db: Db, now: Date): Promise<void> {
  const { data, error } = await db.from('call_tracker_connections').select('id')
  if (error) throw new Error(error.message)
  for (const { id } of data) {
    try {
      await readConnection(db, id, now)
    } catch (failure) {
      console.error(`reading connection ${id} failed`, failure)
    }
  }
}
