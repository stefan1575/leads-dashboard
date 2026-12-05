// One read of a connection's call tracker API: its companies, numbers, every call and text it lists,
// and the recordings the app doesn't have yet. Each answer is stored as received.
import type { DeliveryKind } from '../../domain/delivery.ts'
import { recordingDue, triesByCall, untried } from '../../domain/recording.ts'
import type { Db } from '../../lib/db.ts'
import {
  readCalls,
  readCompanies,
  readNumbers,
  readRecording,
  readTexts,
} from '../call-tracker/client.ts'
import type { Answer } from '../call-tracker/client.ts'
import { everyRow } from '../db.ts'
import { findConnection, take } from './deliveries.ts'
import type { Connection } from './deliveries.ts'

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
 * Calls with a recording the app has no copy of yet and is due to try again, as `recordingDue` says.
 */
async function recordingsWanted(
  db: Db,
  connection: Connection,
  now: Date,
): Promise<{ trackerId: string; url: string }[]> {
  const calls = await everyRow((from, to) =>
    db
      .from('messages')
      .select('tracker_id, recording_url')
      .eq('connection_id', connection.id)
      .eq('kind', 'call')
      .not('recording_url', 'is', null)
      .order('tracker_id')
      .range(from, to),
  )
  const tried = await everyRow((from, to) =>
    db
      .from('deliveries')
      .select('id, about, accepted, status, received_at')
      .eq('connection_id', connection.id)
      .eq('kind', 'recording')
      .order('id')
      .range(from, to),
  )
  const tries = triesByCall(
    tried.map((attempt) => ({
      about: attempt.about,
      accepted: attempt.accepted,
      status: attempt.status,
      receivedAt: attempt.received_at,
    })),
  )
  return calls.flatMap((row) =>
    row.recording_url && recordingDue(tries.get(row.tracker_id) ?? untried, now)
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
  const connections = await everyRow((from, to) =>
    db
      .from('call_tracker_connections')
      .select('id')
      .order('id')
      .range(from, to),
  )
  for (const { id } of connections) {
    try {
      await readConnection(db, id, now)
    } catch (failure) {
      console.error(`reading connection ${id} failed`, failure)
    }
  }
}
