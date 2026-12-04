// Reads the call tracker's API: its companies, numbers, calls and texts, each
// answer kept exactly as received, and a copy of every recording the app lacks.

import { and, desc, eq, isNull, max } from 'drizzle-orm'

import {
  CallTrackerUnreachable,
  callSchema,
  callsPageSchema,
  companiesSchema,
  numbersSchema,
  recordingPath,
  textsPageSchema,
} from '#/server/call-tracker'
import { schema } from '#/server/db/database'
import { recordingGone } from '#/domain/recording'
import { refusedRecordingAnswers } from '#/server/recordings/recordings'
import { keep } from './deliveries'
import { deriveMessages } from './messages'
import type { Delivery } from './deliveries'
import type { Answer, CallTracker } from '#/server/call-tracker'
import type { Database } from '#/server/db/database'
import type { z } from 'zod'

const decoder = new TextDecoder()

/**
 * Keeps an answer; it is accepted when it is a 200 holding what `shape`
 * describes. What is kept is added to `seen`.
 */
async function keepAnswer<T extends z.ZodType>(
  db: Database,
  answer: Answer,
  shape: T,
  seen: Array<Delivery>,
): Promise<{
  kept: Awaited<ReturnType<typeof keep>>
  data: z.infer<T> | null
}> {
  let refusal: string | null = null
  let data: z.infer<T> | null = null
  if (answer.status !== 200) {
    refusal = `The API answered ${String(answer.status)}`
  } else {
    let json: unknown
    try {
      json = JSON.parse(decoder.decode(answer.bytes))
    } catch {
      json = undefined
    }
    const parsed = shape.safeParse(json)
    if (parsed.success) data = parsed.data
    else refusal = 'The answer is not in the shape the app reads'
  }
  const kept = await keep(db, {
    channel: 'api',
    request: answer.request,
    httpStatus: answer.status,
    signature: null,
    body: answer.bytes,
    contentType: answer.contentType,
    accepted: refusal === null,
    refusal,
  })
  seen.push(kept)
  return { kept, data }
}

/** Reads every page of a list after `since`, keeping each and deriving its Messages. */
async function readPages(
  db: Database,
  read: (page: number) => Promise<Answer>,
  shape: typeof callsPageSchema | typeof textsPageSchema,
  seen: Array<Delivery>,
): Promise<void> {
  for (let page = 1; ; page++) {
    const { kept, data } = await keepAnswer(db, await read(page), shape, seen)
    if (data === null) return
    await deriveMessages(db, kept)
    if (!data.hasMore) return
  }
}

/**
 * Where to read from next, given the newest time already read. The API lists
 * only what is strictly after `since`, and more can still arrive at that same
 * millisecond, so the next read starts a millisecond earlier. What is read
 * twice is one Message, kept by its id.
 */
const sinceAfter = (newest: Date | null): string | null =>
  newest === null ? null : new Date(newest.getTime() - 1).toISOString()

/** How asking for one recording went in a timed read. */
export type RecordingAttempt =
  | { callId: string; kind: 'answered'; delivery: Delivery }
  | { callId: string; kind: 'unreachable'; message: string }

export interface PollResult {
  /**
   * The answers to the lists it asked for, in the order they came, as kept:
   * not those about one call or recording, which say how that one stands
   * rather than the API.
   */
  answers: Array<Delivery>
  /** Each recording asked for in this read, in the order asked. */
  recordings: Array<RecordingAttempt>
}

/**
 * The timed read: the call tracker's companies, numbers, calls and texts, and
 * the recordings the app lacks. Throws `CallTrackerUnreachable` when a list
 * got no answer at all; a recording that got none is told in `recordings`, so
 * the lists already read still count. Each list's answer is added to `seen`
 * as it is kept, so the answers that came before a list got none are there
 * even when it throws.
 */
export async function pollOnce(
  db: Database,
  callTracker: CallTracker,
  seen: Array<Delivery> = [],
): Promise<PollResult> {
  await keepAnswer(db, await callTracker.companies(), companiesSchema, seen)
  await keepAnswer(db, await callTracker.numbers(), numbersSchema, seen)

  // Calls the API has already listed are not asked for again; a call only the webhook has sent is.
  const callsSince = sinceAfter(await newestListedCall(db))
  await readPages(
    db,
    (page) => callTracker.calls(callsSince, page),
    callsPageSchema,
    seen,
  )
  await readWebhookCalls(db, callTracker)

  const [texts] = await db
    .select({ since: max(schema.messages.occurredAt) })
    .from(schema.messages)
    .where(eq(schema.messages.kind, 'text'))
  const textsSince = sinceAfter(texts?.since ?? null)
  await readPages(
    db,
    (page) => callTracker.texts(textsSince, page),
    textsPageSchema,
    seen,
  )

  const recordings = await copyRecordings(db, callTracker)
  return { answers: seen, recordings }
}

/** When the newest call the API has listed finished. */
async function newestListedCall(db: Database): Promise<Date | null> {
  const [calls] = await db
    .select({ since: max(schema.messages.finishedAt) })
    .from(schema.messages)
    .where(
      and(eq(schema.messages.kind, 'call'), eq(schema.messages.channel, 'api')),
    )
  return calls?.since ?? null
}

/**
 * Asks the API for each call only the webhook has sent, whatever finish time
 * the webhook gave it. The API can list a call late, or correct its finish
 * time to one before where the next listing starts, so the listing alone may
 * never bring it; the API's version of each is read by its id instead, and
 * replaces the webhook's once the API has it. Every answer is kept.
 */
async function readWebhookCalls(
  db: Database,
  callTracker: CallTracker,
): Promise<void> {
  const behind = await db
    .select({ id: schema.messages.id })
    .from(schema.messages)
    .where(
      and(
        eq(schema.messages.kind, 'call'),
        eq(schema.messages.channel, 'webhook'),
      ),
    )
  for (const { id } of behind) {
    const { kept, data } = await keepAnswer(
      db,
      await callTracker.call(id),
      callSchema,
      [],
    )
    if (data !== null) await deriveMessages(db, kept)
  }
}

/**
 * Copies each recording the app doesn't have yet into its own storage. The copy
 * is the delivery that holds the recording's audio, kept exactly as received,
 * so a copy can't be left half made. One already received is used again;
 * otherwise it is asked for, and every answer is kept. One that isn't a
 * recording is kept as refused, and the recording is asked for again next
 * time, until the call tracker has said it is gone or kept answering with
 * something that isn't one (see `recordingGone`): then it is asked for no more.
 * Gives back how each one asked for went; once one gets no answer at all, the
 * rest wait for the next read.
 */
export async function copyRecordings(
  db: Database,
  callTracker: CallTracker,
): Promise<Array<RecordingAttempt>> {
  const missing = await db
    .select({ id: schema.messages.id })
    .from(schema.messages)
    .leftJoin(
      schema.recordings,
      eq(schema.recordings.callId, schema.messages.id),
    )
    .where(
      and(
        eq(schema.messages.hasRecording, true),
        isNull(schema.recordings.callId),
      ),
    )
  const refused = await refusedRecordingAnswers(
    db,
    missing.map(({ id }) => id),
  )
  const attempts: Array<RecordingAttempt> = []
  for (const { id } of missing) {
    let deliveryId = await receivedRecording(db, id)
    if (deliveryId === null) {
      if (recordingGone(refused.get(id) ?? [])) continue
      let delivery: Delivery
      try {
        delivery = await askForRecording(db, callTracker, id)
      } catch (error) {
        if (!(error instanceof CallTrackerUnreachable)) throw error
        attempts.push({
          callId: id,
          kind: 'unreachable',
          message: error.message,
        })
        break
      }
      attempts.push({ callId: id, kind: 'answered', delivery })
      if (!delivery.accepted) continue
      deliveryId = delivery.id
    }
    await db
      .insert(schema.recordings)
      .values({ callId: id, deliveryId })
      .onConflictDoNothing()
  }
  return attempts
}

/** The newest accepted delivery of a call's recording, if one has come in. */
async function receivedRecording(
  db: Database,
  callId: string,
): Promise<number | null> {
  const [received] = await db
    .select({ id: schema.deliveries.id })
    .from(schema.deliveries)
    .where(
      and(
        eq(schema.deliveries.channel, 'api'),
        eq(schema.deliveries.request, `GET ${recordingPath(callId)}`),
        eq(schema.deliveries.accepted, true),
      ),
    )
    .orderBy(desc(schema.deliveries.id))
    .limit(1)
  return received?.id ?? null
}

/**
 * Asks once more for a recording the call tracker refused, even one it said
 * was gone, and keeps the copy when it is one now.
 */
export async function askAgainForRecording(
  db: Database,
  callTracker: CallTracker,
  callId: string,
): Promise<void> {
  const delivery = await askForRecording(db, callTracker, callId)
  if (!delivery.accepted) return
  await db
    .insert(schema.recordings)
    .values({ callId, deliveryId: delivery.id })
    .onConflictDoNothing()
}

/** Asks the call tracker for a recording, keeping its answer, accepted when it is one. */
async function askForRecording(
  db: Database,
  callTracker: CallTracker,
  callId: string,
): Promise<Delivery> {
  const answer = await callTracker.recording(callId)
  const refusal =
    answer.status !== 200
      ? `The API answered ${String(answer.status)}`
      : !answer.contentType.startsWith('audio/')
        ? `The answer is ${answer.contentType || 'of no type'}, not audio`
        : null
  const kept = await keep(db, {
    channel: 'api',
    request: answer.request,
    httpStatus: answer.status,
    signature: null,
    body: answer.bytes,
    contentType: answer.contentType,
    accepted: refusal === null,
    refusal,
  })
  return kept
}
