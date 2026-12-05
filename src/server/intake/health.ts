// Health: one read of a connection, then a check of each part between its call tracker and the app,
// recorded with record_health, which keeps each part's state and logs every change of its status.
import {
  apiFindings,
  apiStopped,
  masked,
  recordingFinding,
  webhookFindings,
} from '../../domain/health.ts'
import type { Finding, KnownCall } from '../../domain/health.ts'
import type { Db } from '../../lib/db.ts'
import { everyRow } from '../db.ts'
import type { Connection } from './deliveries.ts'
import { readConnection } from './read.ts'

/** The webhook's parts, from what has come in for the connection, at `now`. */
async function webhookCheck(
  db: Db,
  connection: Connection,
  now: Date,
): Promise<Finding[]> {
  const newest = await db
    .from('deliveries')
    .select('received_at, accepted, refused_because')
    .eq('connection_id', connection.id)
    .eq('channel', 'webhook')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (newest.error) throw new Error(newest.error.message)
  const watched = await db
    .from('health')
    .select('first_checked_at')
    .eq('connection_id', connection.id)
    .eq('part', 'webhook')
    .maybeSingle()
  if (watched.error) throw new Error(watched.error.message)
  const webhooks = await everyRow((from, to) =>
    db
      .from('deliveries')
      .select('id, about')
      .eq('connection_id', connection.id)
      .eq('channel', 'webhook')
      .not('about', 'is', null)
      .order('id')
      .range(from, to),
  )
  const byWebhook = new Set(webhooks.map((row) => row.about))
  const calls = await everyRow((from, to) =>
    db
      .from('messages')
      .select('tracker_id, at, duration_seconds')
      .eq('connection_id', connection.id)
      .eq('kind', 'call')
      .order('tracker_id')
      .range(from, to),
  )
  const known: KnownCall[] = calls.map((call) => ({
    callId: call.tracker_id,
    startedAt: new Date(call.at).toISOString(),
    durationSeconds: call.duration_seconds ?? 0,
    cameByWebhook: byWebhook.has(call.tracker_id),
  }))
  return webhookFindings(
    known,
    newest.data && {
      receivedAt: new Date(newest.data.received_at).toISOString(),
      accepted: newest.data.accepted,
      refusedBecause: newest.data.refused_because,
    },
    watched.data && new Date(watched.data.first_checked_at),
    now,
  )
}

/** Reads one connection once, as at `now`, and records what each part between it and the app is doing. */
export async function checkConnection(
  db: Db,
  connectionId: string,
  now: Date,
): Promise<Finding[]> {
  const report = await readConnection(db, connectionId, now)
  const api = apiFindings(report.answers)
  const findings = [
    ...api,
    recordingFinding(apiStopped(api), report.recordings),
    ...(await webhookCheck(db, report.connection, now)),
  ].map((finding) => ({
    ...finding,
    message:
      finding.message === null
        ? null
        : masked(finding.message, [
            report.connection.apiKey,
            report.connection.webhookSecret,
          ]),
  }))
  const { error } = await db.rpc('record_health', {
    p_connection_id: connectionId,
    p_checked_at: now.toISOString(),
    p_findings: findings.map((finding) => ({
      part: finding.part,
      status: finding.status,
      message: finding.message,
      keep: finding.keep ?? false,
    })),
  })
  if (error) throw new Error(error.message)
  return findings
}

/** Checks every connection of one agency, as at `now`. */
export async function checkAgency(
  db: Db,
  agencyId: string,
  now: Date,
): Promise<void> {
  const connections = await everyRow((from, to) =>
    db
      .from('call_tracker_connections')
      .select('id')
      .eq('agency_id', agencyId)
      .order('id')
      .range(from, to),
  )
  for (const { id } of connections) await checkConnection(db, id, now)
}

/** Reads and checks every connection once, as at `now`. One that fails doesn't stop the others. */
export async function checkAll(db: Db, now: Date): Promise<void> {
  const connections = await everyRow((from, to) =>
    db
      .from('call_tracker_connections')
      .select('id')
      .order('id')
      .range(from, to),
  )
  for (const { id } of connections) {
    try {
      await checkConnection(db, id, now)
    } catch (failure) {
      console.error(`checking connection ${id} failed`, failure)
    }
  }
}
