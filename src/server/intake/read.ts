// One read of a connection's call tracker API: its companies, numbers, every call and text it lists,
// and the recordings the app doesn't have yet. Each answer is stored as received.
import type { DeliveryKind } from '../../domain/delivery.ts'
import { apiFindings, apiStopped } from '../../domain/health.ts'
import type { ApiAnswer, RecordingTry } from '../../domain/health.ts'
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
import type { Connection, Stored } from './deliveries.ts'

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
): Promise<Stored> {
  return take(db, {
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

/** The call tracker's own message in an answer: the error or message it names, or its text when short. */
export function said(answer: Answer): string | null {
  if (answer.body.length === 0 || answer.body.length > 2000) return null
  const text = new TextDecoder().decode(answer.body).trim()
  try {
    const json: unknown = JSON.parse(text)
    if (typeof json === 'object' && json !== null && !Array.isArray(json)) {
      const fields = json as Record<string, unknown>
      for (const name of ['error', 'message'])
        if (typeof fields[name] === 'string') return fields[name]
    }
    return null
  } catch {
    return answer.contentType?.startsWith('text/') ? text.slice(0, 300) : null
  }
}

/** What one read got: each listing's answer and each recording it tried, for Health to check. */
export interface ReadReport {
  connection: Connection
  answers: ApiAnswer[]
  recordings: RecordingTry[]
}

/**
 * Reads one connection's call tracker once, as at `now`. When the API lets none of its listings through
 * (it can't be reached, refuses the key or limits the rate), the read stops before the recordings.
 */
export async function readConnection(
  db: Db,
  connectionId: string,
  now: Date,
): Promise<ReadReport> {
  const connection = await findConnection(db, connectionId)
  if (!connection) throw new Error(`no connection ${connectionId}`)
  const answers: ApiAnswer[] = []
  const listings = [
    ['companies', readCompanies],
    ['numbers', readNumbers],
    ['calls', readCalls],
    ['texts', readTexts],
  ] as const
  for (const [kind, readListing] of listings) {
    const answer = await readListing(connection)
    const stored = await keep(db, connection, now, kind, answer)
    answers.push({
      what: kind,
      status: answer.status,
      unreachable: answer.unreachable,
      said: said(answer),
      refusedBecause: stored.refusedBecause,
    })
  }
  const recordings: RecordingTry[] = []
  if (apiStopped(apiFindings(answers)))
    return { connection, answers, recordings }
  const wanted = await recordingsWanted(db, connection, now)
  // A few at a time, so a long history of recordings is copied quickly without flooding the call tracker.
  const workers = Array.from({ length: 4 }, async () => {
    for (let next = wanted.shift(); next; next = wanted.shift()) {
      const answer = readRecording(connection, next.url)
      if (!answer) continue
      const got = await answer
      const stored = await keep(
        db,
        connection,
        now,
        'recording',
        got,
        next.trackerId,
      )
      recordings.push({
        callId: next.trackerId,
        status: got.status,
        said: said(got),
        accepted: stored.accepted,
        refusedBecause: stored.refusedBecause,
      })
    }
  })
  await Promise.all(workers)
  return { connection, answers, recordings }
}
