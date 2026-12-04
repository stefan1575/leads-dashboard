// Health: checks each part of the chain between the call tracker and the app,
// keeps how each part stands and every change of its status, and reads them
// back for the Health page.

import { and, asc, count, desc, eq, gt, like, lte, min } from 'drizzle-orm'

import {
  answerWords,
  anyFailing,
  apiChain,
  chainFindings,
  failedApiPart,
  healthParts,
  maskSecrets,
  nextState,
  webhookFindings,
} from '#/domain/health'
import { CallTrackerUnreachable } from '#/server/call-tracker'
import { schema } from '#/server/db/database'
import { bodyText } from '#/server/intake/deliveries'
import { askAgainForRecording, pollOnce } from '#/server/intake/poll'
import type {
  ApiOutcome,
  Finding,
  PartState,
  StatusChange,
} from '#/domain/health'
import type { CallTracker } from '#/server/call-tracker'
import type { Database } from '#/server/db/database'
import type { Delivery } from '#/server/intake/deliveries'
import type { RecordingAttempt } from '#/server/intake/poll'

export interface HealthOptions {
  /** What must never be shown in full: the API key and the webhook's secret. */
  secrets: ReadonlyArray<string>
  /** How long a finished call's webhook may take to come before it counts as missing. */
  webhookGraceSeconds: number
  now: () => Date
}

/** How the call tracker answered, in its own words where it gave some. */
function answerMessage(delivery: Delivery): string {
  if (delivery.httpStatus !== null && delivery.httpStatus !== 200) {
    const words = answerWords(bodyText(delivery))
    return `The call tracker answered ${String(delivery.httpStatus)}${words === '' ? '' : `: ${words}`}`
  }
  return delivery.refusal ?? 'Accepted'
}

const outcomeOf = (delivery: Delivery): ApiOutcome => ({
  kind: 'answered',
  httpStatus: delivery.httpStatus ?? 0,
  accepted: delivery.accepted,
  message: answerMessage(delivery),
})

const recordingPrefix = 'GET /v1/recordings/'

/** The newest answer the call tracker gave when asked for a recording. */
async function newestRecordingAnswer(db: Database): Promise<Delivery | null> {
  const [newest] = await db
    .select()
    .from(schema.deliveries)
    .where(
      and(
        eq(schema.deliveries.channel, 'api'),
        like(schema.deliveries.request, `${recordingPrefix}%`),
      ),
    )
    .orderBy(desc(schema.deliveries.id))
    .limit(1)
  return newest ?? null
}

type RecordingFinding = { status: 'ok' | 'failing'; message: string }

/** How one recording asked for went, as a finding. */
function attemptFinding(attempt: RecordingAttempt): RecordingFinding {
  if (attempt.kind === 'unreachable')
    return { status: 'failing', message: attempt.message }
  return attempt.delivery.accepted
    ? {
        status: 'ok',
        message: `The newest recording asked for came: call ${attempt.callId}`,
      }
    : {
        status: 'failing',
        message: `The recording of call ${attempt.callId} didn't come. ${answerMessage(attempt.delivery)}`,
      }
}

/**
 * Recording downloads: every recording asked for in this read came. When
 * none was asked for, the newest one asked for before is looked at, and asked
 * for once more if it didn't come, so a part that has healed shows as healed
 * without waiting for a new call.
 */
async function recordingFinding(
  db: Database,
  callTracker: CallTracker,
  attempts: ReadonlyArray<RecordingAttempt>,
): Promise<RecordingFinding> {
  const findings = attempts.map(attemptFinding)
  const failing = findings.find((finding) => finding.status === 'failing')
  if (failing !== undefined) return failing
  const newestNow = findings.at(-1)
  if (newestNow !== undefined) return newestNow

  const newest = await newestRecordingAnswer(db)
  if (newest === null)
    return {
      status: 'ok',
      message: 'No call has had a recording to download yet',
    }
  const callId = decodeURIComponent(
    newest.request.slice(recordingPrefix.length),
  )
  if (newest.accepted)
    return attemptFinding({ callId, kind: 'answered', delivery: newest })
  try {
    await askAgainForRecording(db, callTracker, callId)
  } catch (error) {
    if (!(error instanceof CallTrackerUnreachable)) throw error
    return { status: 'failing', message: error.message }
  }
  return attemptFinding({
    callId,
    kind: 'answered',
    delivery: (await newestRecordingAnswer(db)) ?? newest,
  })
}

/** The API's parts, from the timed read run now. */
async function apiFindings(
  db: Database,
  callTracker: CallTracker,
): Promise<Array<Finding>> {
  // The lists' answers in the order they came, kept even when a later list
  // got no answer, so the first failure in that order is the one shown.
  const answers: Array<Delivery> = []
  let unreachable: string | null = null
  let attempts: Array<RecordingAttempt> = []
  try {
    attempts = (await pollOnce(db, callTracker, answers)).recordings
  } catch (error) {
    if (!(error instanceof CallTrackerUnreachable)) throw error
    unreachable = error.message
  }
  const read = answers.length
  const refused = answers.find((answer) => !answer.accepted)
  const outcome: ApiOutcome =
    refused !== undefined
      ? outcomeOf(refused)
      : unreachable !== null
        ? { kind: 'unreachable', message: unreachable }
        : { kind: 'answered', httpStatus: 200, accepted: true, message: '' }
  const worked = {
    reach: 'The call tracker answered',
    apiKey: 'The call tracker took the API key',
    rateLimit: 'Under the rate limit',
    timedRead: `Read ${read === 1 ? '1 answer' : `${String(read)} answers`}, each in the shape the app reads`,
  }
  const failed = failedApiPart(outcome)
  if (failed !== null) return chainFindings(apiChain, failed, worked)
  const recordings = await recordingFinding(db, callTracker, attempts)
  return chainFindings(
    apiChain,
    recordings.status === 'failing'
      ? { part: 'recordings', message: recordings.message }
      : null,
    { ...worked, recordings: recordings.message },
  )
}

/** The webhook's parts, from what has come in to it. */
async function webhookPartFindings(
  db: Database,
  now: Date,
  graceSeconds: number,
): Promise<Array<Finding>> {
  const [latest] = await db
    .select({
      receivedAt: schema.deliveries.receivedAt,
      accepted: schema.deliveries.accepted,
      refusal: schema.deliveries.refusal,
    })
    .from(schema.deliveries)
    .where(eq(schema.deliveries.channel, 'webhook'))
    .orderBy(desc(schema.deliveries.id))
    .limit(1)
  // Calls that finished before the app first heard from the call tracker
  // could never have come to its webhook.
  const [first] = await db
    .select({ at: min(schema.deliveries.receivedAt) })
    .from(schema.deliveries)
  const firstHeard = first?.at ?? null
  const after =
    latest === undefined
      ? firstHeard
      : firstHeard === null || latest.receivedAt > firstHeard
        ? latest.receivedAt
        : firstHeard
  let unannounced = 0
  if (after !== null) {
    const [missed] = await db
      .select({ n: count() })
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.kind, 'call'),
          eq(schema.messages.channel, 'api'),
          gt(schema.messages.finishedAt, after),
          lte(
            schema.messages.finishedAt,
            new Date(now.getTime() - graceSeconds * 1000),
          ),
        ),
      )
    unannounced = missed?.n ?? 0
  }
  return webhookFindings({ latest: latest ?? null, unannounced })
}

/**
 * Runs the timed read and checks every part: the API's from how the read
 * went, the webhook's from what has come in. Keeps each part's new state and
 * every change of status, all at once.
 */
export async function checkHealth(
  db: Database,
  callTracker: CallTracker,
  options: HealthOptions,
): Promise<void> {
  const findings = [
    ...(await apiFindings(db, callTracker)),
    ...(await webhookPartFindings(
      db,
      options.now(),
      options.webhookGraceSeconds,
    )),
  ].map((finding) => ({
    ...finding,
    message: maskSecrets(finding.message, options.secrets),
  }))
  const now = options.now()
  await db.transaction(async (tx) => {
    const previous = new Map(
      (await tx.select().from(schema.healthParts)).map((row) => [
        row.part,
        row,
      ]),
    )
    for (const finding of findings) {
      const { state, change } = nextState(
        previous.get(finding.part),
        finding,
        now,
      )
      await tx
        .insert(schema.healthParts)
        .values(state)
        .onConflictDoUpdate({ target: schema.healthParts.part, set: state })
      if (change !== null) await tx.insert(schema.healthChanges).values(change)
    }
  })
}

export interface Health {
  /** Every part, in the order of `healthParts`; null for one never checked. */
  parts: Array<{ part: PartState['part']; state: PartState | null }>
  /** Every change of status, the newest first. */
  changes: Array<StatusChange>
}

export async function readHealth(db: Database): Promise<Health> {
  const states = new Map(
    (await db.select().from(schema.healthParts)).map((row) => [row.part, row]),
  )
  const changes = await db
    .select()
    .from(schema.healthChanges)
    .orderBy(desc(schema.healthChanges.at), desc(schema.healthChanges.id))
  return {
    parts: healthParts.map((part) => ({
      part,
      state: states.get(part) ?? null,
    })),
    changes,
  }
}

/** Whether some part is failing, for Health's red mark in the menu. */
export async function healthFailing(db: Database): Promise<boolean> {
  return anyFailing(
    await db
      .select({ status: schema.healthParts.status })
      .from(schema.healthParts)
      .orderBy(asc(schema.healthParts.part)),
  )
}
