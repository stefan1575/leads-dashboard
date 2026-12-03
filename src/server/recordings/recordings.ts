// Calls' recordings in the app's own storage: which state each is in, and its
// audio for a player, a part at a time so the player can seek.

import { and, eq, inArray } from 'drizzle-orm'

import { byteRange, recordingState } from '#/domain/recording'
import { recordingPath } from '#/server/call-tracker'
import { schema } from '#/server/db/database'
import type { RecordingState, RefusedAnswer } from '#/domain/recording'
import type { Database } from '#/server/db/database'

/** How many ids one query asks about at most, well inside Postgres's limit on parameters. */
const chunk = 1000

/** Each refused answer the call tracker gave for these calls' recordings, by call. */
export async function refusedRecordingAnswers(
  db: Database,
  callIds: ReadonlyArray<string>,
): Promise<Map<string, Array<RefusedAnswer>>> {
  const byRequest = new Map(
    callIds.map((id) => [`GET ${recordingPath(id)}`, id]),
  )
  const refused = new Map<string, Array<RefusedAnswer>>()
  const requests = [...byRequest.keys()]
  for (let i = 0; i < requests.length; i += chunk) {
    const rows = await db
      .select({
        request: schema.deliveries.request,
        httpStatus: schema.deliveries.httpStatus,
      })
      .from(schema.deliveries)
      .where(
        and(
          eq(schema.deliveries.channel, 'api'),
          eq(schema.deliveries.accepted, false),
          inArray(schema.deliveries.request, requests.slice(i, i + chunk)),
        ),
      )
    for (const { request, httpStatus } of rows) {
      const id = byRequest.get(request)
      if (id === undefined) continue
      const list = refused.get(id) ?? []
      list.push({ httpStatus })
      refused.set(id, list)
    }
  }
  return refused
}

/** The state of each of these calls' recordings, by call. */
export async function recordingStates(
  db: Database,
  calls: ReadonlyArray<{ id: string; hasRecording: boolean }>,
): Promise<Map<string, RecordingState>> {
  const recorded = calls.filter((call) => call.hasRecording)
  const ids = recorded.map((call) => call.id)
  const copied = new Set<string>()
  for (let i = 0; i < ids.length; i += chunk) {
    const rows = await db
      .select({ callId: schema.recordings.callId })
      .from(schema.recordings)
      .where(inArray(schema.recordings.callId, ids.slice(i, i + chunk)))
    for (const { callId } of rows) copied.add(callId)
  }
  const refused = await refusedRecordingAnswers(
    db,
    ids.filter((id) => !copied.has(id)),
  )
  return new Map(
    calls.map((call) => [
      call.id,
      recordingState({
        hasRecording: call.hasRecording,
        copied: copied.has(call.id),
        refused: refused.get(call.id) ?? [],
      }),
    ]),
  )
}

/**
 * A call's recording from the app's copy, as a player asks for it: the whole
 * of it, or the part its `Range` header names, so it can seek. 404 when the
 * app has no copy.
 */
export async function recordingResponse(
  db: Database,
  callId: string,
  request: Request,
): Promise<Response> {
  const [copy] = await db
    .select({
      body: schema.deliveries.body,
      contentType: schema.deliveries.contentType,
    })
    .from(schema.recordings)
    .innerJoin(
      schema.deliveries,
      eq(schema.deliveries.id, schema.recordings.deliveryId),
    )
    .where(eq(schema.recordings.callId, callId))
  if (copy === undefined)
    return new Response('The app has no copy of this recording.', {
      status: 404,
    })
  const size = copy.body.byteLength
  const headers = {
    'accept-ranges': 'bytes',
    'content-type': copy.contentType ?? 'application/octet-stream',
    'cache-control': 'private, max-age=3600',
  }
  const range = byteRange(request.headers.get('range'), size)
  if (range === 'unsatisfiable')
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${String(size)}` },
    })
  if (range === null)
    return new Response(copy.body.slice(), {
      status: 200,
      headers: { ...headers, 'content-length': String(size) },
    })
  const part = copy.body.slice(range.start, range.end + 1)
  return new Response(part, {
    status: 206,
    headers: {
      ...headers,
      'content-length': String(part.byteLength),
      'content-range': `bytes ${String(range.start)}-${String(range.end)}/${String(size)}`,
    },
  })
}
