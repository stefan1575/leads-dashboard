// One read of a connection's call tracker API: its companies, numbers, every call and text it lists,
// and the recordings the app doesn't have yet. Each answer is stored as received.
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

/** After a failed copy of a recording, the wait before the next try: an hour, doubling to a day. */
const firstWait = 60 * 60 * 1000
const longestWait = 24 * firstWait

function retryAfter(failures: number): number {
  return Math.min(firstWait * 2 ** Math.max(0, failures - 1), longestWait)
}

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

/**
 * Calls with a recording the app has no copy of yet. One whose copy failed is tried again on a later
 * read, waiting longer after each failure, since a recording that is missing now can come back.
 */
async function recordingsWanted(
  db: Db,
  connection: Connection,
  now: Date,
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
    .select('about, accepted, received_at')
    .eq('connection_id', connection.id)
    .eq('kind', 'recording')
  if (triedError) throw new Error(triedError.message)
  const failed = new Map<string, { count: number; last: number }>()
  const copied = new Set<string>()
  for (const attempt of tried) {
    if (attempt.about === null) continue
    if (attempt.accepted) {
      copied.add(attempt.about)
      continue
    }
    const at = Date.parse(attempt.received_at)
    const before = failed.get(attempt.about)
    failed.set(attempt.about, {
      count: (before?.count ?? 0) + 1,
      last: Math.max(before?.last ?? at, at),
    })
  }
  const due = (trackerId: string): boolean => {
    if (copied.has(trackerId)) return false
    const failures = failed.get(trackerId)
    return (
      !failures || now.getTime() - failures.last >= retryAfter(failures.count)
    )
  }
  return data.flatMap((row) =>
    row.recording_url && due(row.tracker_id)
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
  await keep(db, connection, now, 'calls', await readCalls(connection))
  await keep(db, connection, now, 'texts', await readTexts(connection))
  const wanted = await recordingsWanted(db, connection, now)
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
