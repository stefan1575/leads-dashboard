// A client's Activity, and the copy of a call's recording it plays. Every function here acts as the
// signed-in staff member, so row level security keeps it to their agency.
import { byDay, periodStart } from '../domain/activity.ts'
import type { ActivityDay, ActivityItem } from '../domain/activity.ts'
import { recordingState, triesByCall, untried } from '../domain/recording.ts'
import type { RecordingTries } from '../domain/recording.ts'
import type { Database } from '../database.types.ts'
import type { Db } from '../lib/db.ts'
import { everyRow, fromBytea } from './db.ts'

type MessageRow = Database['public']['Tables']['messages']['Row']

export interface Activity {
  /** The period shown, from `since` up to `until`; both null when the agency has heard nothing yet. */
  since: string | null
  until: string | null
  days: ActivityDay[]
}

function failed(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

export const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * When the agency last heard from its call trackers: the newest delivery it has. The period is counted
 * back from here, the time the reads and webhooks were given, so a page shows what they brought.
 */
export async function lastHeard(db: Db): Promise<Date | null> {
  const { data, error } = await db
    .from('deliveries')
    .select('received_at')
    .order('received_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  failed(error)
  return data ? new Date(data.received_at) : null
}

export async function companyNames(db: Db): Promise<Map<string, string>> {
  const companies = await everyRow((from, to) =>
    db
      .from('companies')
      .select('connection_id, tracker_id, name')
      .order('connection_id')
      .order('tracker_id')
      .range(from, to),
  )
  return new Map(
    companies.map((company) => [
      `${company.connection_id}/${company.tracker_id}`,
      company.name,
    ]),
  )
}

export async function sources(db: Db): Promise<Map<string, string>> {
  const numbers = await everyRow((from, to) =>
    db
      .from('tracking_numbers')
      .select('connection_id, number, source')
      .order('connection_id')
      .order('number')
      .range(from, to),
  )
  return new Map(
    numbers.map((number) => [
      `${number.connection_id}/${number.number}`,
      number.source,
    ]),
  )
}

export function activityItem(
  row: MessageRow,
  names: Map<string, string>,
  numbers: Map<string, string>,
  tries: Map<string, RecordingTries>,
): ActivityItem {
  const common = {
    id: row.id,
    trackerId: row.tracker_id,
    companyId: row.company_id,
    companyName: names.get(`${row.connection_id}/${row.company_id}`) ?? null,
    trackingNumber: row.tracking_number,
    customerNumber: row.customer_number,
    customerName: row.customer_name,
    direction: row.direction,
    at: new Date(row.at).toISOString(),
    source: numbers.get(`${row.connection_id}/${row.tracking_number}`) ?? null,
  }
  if (row.kind === 'text')
    return { ...common, kind: 'text', body: row.body ?? '', recording: 'none' }
  if (row.status === null || row.duration_seconds === null)
    throw new Error(`call ${row.tracker_id} has no status or duration`)
  return {
    ...common,
    kind: 'call',
    status: row.status,
    durationSeconds: row.duration_seconds,
    recordingUrl: row.recording_url,
    recording: recordingState(
      row.recording_url !== null,
      tries.get(`${row.connection_id}/${row.tracker_id}`) ?? untried,
    ),
  }
}

/** How far the copy of each of a client's calls' recordings from `since` on got, by connection and call. */
export async function recordingTries(
  db: Db,
  clientId: string,
  since: string,
): Promise<Map<string, RecordingTries>> {
  const asked = { client_id: clientId, since }
  const attempts = await everyRow((from, to) =>
    db
      .rpc('client_recording_attempts', asked)
      .select('id, connection_id, about, accepted, status, received_at')
      .order('id')
      .range(from, to),
  )
  return triesByCall(
    attempts.map((attempt) => ({
      about:
        attempt.about === null
          ? null
          : `${attempt.connection_id}/${attempt.about}`,
      accepted: attempt.accepted,
      status: attempt.status,
      receivedAt: attempt.received_at,
    })),
  )
}

/** A client's calls and texts of the last 30 days, by day, newest first. None for no client. */
export async function clientActivity(
  db: Db,
  clientId: string,
): Promise<Activity> {
  const until = uuid.test(clientId) ? await lastHeard(db) : null
  if (!until) return { since: null, until: null, days: [] }
  const since = periodStart(until).toISOString()
  const messages = await everyRow((from, to) =>
    db
      .rpc('client_messages', { client_id: clientId })
      .gte('at', since)
      .order('at', { ascending: false })
      .order('id')
      .range(from, to),
  )
  const tries = await recordingTries(db, clientId, since)
  const names = await companyNames(db)
  const numbers = await sources(db)
  return {
    since,
    until: until.toISOString(),
    days: byDay(
      messages.map((row) => activityItem(row, names, numbers, tries)),
    ),
  }
}

/** The kept copy of a call's recording, by the call's Message id. Null when there is none to play. */
export async function recordingOf(
  db: Db,
  messageId: string,
): Promise<{ contentType: string; bytes: Uint8Array } | null> {
  if (!uuid.test(messageId)) return null
  const message = await db
    .from('messages')
    .select('connection_id, tracker_id')
    .eq('id', messageId)
    .eq('kind', 'call')
    .maybeSingle()
  failed(message.error)
  if (!message.data) return null
  const { data, error } = await db
    .from('deliveries')
    .select('content_type, body')
    .eq('connection_id', message.data.connection_id)
    .eq('kind', 'recording')
    .eq('about', message.data.tracker_id)
    .eq('accepted', true)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  failed(error)
  if (!data) return null
  return {
    contentType: data.content_type ?? 'application/octet-stream',
    bytes: fromBytea(data.body),
  }
}
