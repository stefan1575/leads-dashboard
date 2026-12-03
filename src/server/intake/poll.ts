// Reads the call tracker's API: its companies, numbers, calls and texts, each
// answer kept exactly as received, and a copy of every recording the app lacks.

import { and, eq, isNull, max } from 'drizzle-orm'

import {
  callsPageSchema,
  companiesSchema,
  numbersSchema,
  textsPageSchema,
} from '#/server/call-tracker'
import { schema } from '#/server/db/database'
import { keep } from './deliveries'
import { deriveMessages } from './messages'
import type { Answer, CallTracker } from '#/server/call-tracker'
import type { Database } from '#/server/db/database'
import type { z } from 'zod'

const decoder = new TextDecoder()

/** Keeps an answer; it is accepted when it is a 200 holding what `shape` describes. */
async function keepAnswer<T extends z.ZodType>(
  db: Database,
  answer: Answer,
  shape: T,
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
    accepted: refusal === null,
    refusal,
  })
  return { kept, data }
}

/** Reads every page of a list after `since`, keeping each and deriving its Messages. */
async function readPages(
  db: Database,
  read: (page: number) => Promise<Answer>,
  shape: typeof callsPageSchema | typeof textsPageSchema,
): Promise<void> {
  for (let page = 1; ; page++) {
    const { kept, data } = await keepAnswer(db, await read(page), shape)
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

export async function pollOnce(
  db: Database,
  callTracker: CallTracker,
): Promise<void> {
  await keepAnswer(db, await callTracker.companies(), companiesSchema)
  await keepAnswer(db, await callTracker.numbers(), numbersSchema)

  // Calls the API has already listed are not asked for again; a call only the webhook has sent is.
  const [calls] = await db
    .select({ since: max(schema.messages.finishedAt) })
    .from(schema.messages)
    .where(
      and(eq(schema.messages.kind, 'call'), eq(schema.messages.channel, 'api')),
    )
  const callsSince = sinceAfter(calls?.since ?? null)
  await readPages(
    db,
    (page) => callTracker.calls(callsSince, page),
    callsPageSchema,
  )

  const [texts] = await db
    .select({ since: max(schema.messages.occurredAt) })
    .from(schema.messages)
    .where(eq(schema.messages.kind, 'text'))
  const textsSince = sinceAfter(texts?.since ?? null)
  await readPages(
    db,
    (page) => callTracker.texts(textsSince, page),
    textsPageSchema,
  )

  await copyRecordings(db, callTracker)
}

/**
 * Copies each recording the app doesn't have yet into its own storage. Every
 * answer is kept as a delivery first; one that isn't a recording is kept as
 * refused, and the recording is asked for again next time.
 */
export async function copyRecordings(
  db: Database,
  callTracker: CallTracker,
): Promise<void> {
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
  for (const { id } of missing) {
    const answer = await callTracker.recording(id)
    const accepted = answer.status === 200
    await keep(db, {
      channel: 'api',
      request: answer.request,
      httpStatus: answer.status,
      signature: null,
      body: answer.bytes,
      accepted,
      refusal: accepted ? null : `The API answered ${String(answer.status)}`,
    })
    if (!accepted) continue
    await db
      .insert(schema.recordings)
      .values({
        callId: id,
        contentType: answer.contentType,
        audio: answer.bytes,
      })
      .onConflictDoNothing()
  }
}
