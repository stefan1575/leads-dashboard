// What became of copying a call's recording from the call tracker, and whether to try again.

/** The tries at copying one call's recording so far. */
export interface RecordingTries {
  /** A copy is kept. */
  copied: boolean
  /** Tries that kept no copy. */
  failures: number
  /** Failed tries the call tracker answered that it has no such recording (404 or 410). */
  goneAnswers: number
  /** When the last failed try was, or null for none. */
  lastFailedAt: string | null
}

/** No tries yet. */
export const untried: RecordingTries = {
  copied: false,
  failures: 0,
  goneAnswers: 0,
  lastFailedAt: null,
}

/** One try at copying a recording, as its delivery records it. */
export interface RecordingAttempt {
  accepted: boolean
  /** The HTTP status the call tracker answered with; null when it couldn't be reached. */
  status: number | null
  receivedAt: string
}

/** The tries one call's recording has had, from every attempt at copying it. */
export function triesOf(attempts: readonly RecordingAttempt[]): RecordingTries {
  let tries = untried
  for (const attempt of attempts) {
    if (attempt.accepted) {
      tries = { ...tries, copied: true }
      continue
    }
    const last = tries.lastFailedAt
    tries = {
      copied: tries.copied,
      failures: tries.failures + 1,
      goneAnswers: tries.goneAnswers + (saysGone(attempt.status) ? 1 : 0),
      lastFailedAt:
        last === null || Date.parse(attempt.receivedAt) > Date.parse(last)
          ? attempt.receivedAt
          : last,
    }
  }
  return tries
}

/** Attempts grouped by the call they are about, as `about` names it. */
export function triesByCall(
  attempts: readonly (RecordingAttempt & { about: string | null })[],
): Map<string, RecordingTries> {
  const grouped = new Map<string, RecordingAttempt[]>()
  for (const attempt of attempts) {
    if (attempt.about === null) continue
    const known = grouped.get(attempt.about)
    if (known) known.push(attempt)
    else grouped.set(attempt.about, [attempt])
  }
  return new Map(
    [...grouped].map(([about, each]) => [about, triesOf(each)] as const),
  )
}

/**
 * What a page says of a call's recording: none was made, a copy plays, the call tracker no longer has
 * it, or it isn't copied yet.
 */
export type RecordingState = 'none' | 'ready' | 'gone' | 'waiting'

/** The answers a call tracker gives for a recording it doesn't have. */
export function saysGone(status: number | null): boolean {
  return status === 404 || status === 410
}

/** After this many answers that a recording is gone, it is not asked for again. */
export const goneAnswersBeforeGivingUp = 3

/** After a failed copy, the wait before the next try: an hour, doubling to a day. */
const firstWait = 60 * 60 * 1000
const longestWait = 24 * firstWait

function retryAfter(failures: number): number {
  return Math.min(firstWait * 2 ** Math.max(0, failures - 1), longestWait)
}

/** What a page says of a call's recording, given whether the call tracker gave a URL for one. */
export function recordingState(
  hasRecording: boolean,
  tries: RecordingTries,
): RecordingState {
  if (!hasRecording) return 'none'
  if (tries.copied) return 'ready'
  if (tries.goneAnswers > 0) return 'gone'
  return 'waiting'
}

/**
 * Whether a read at `now` tries to copy the recording. One whose copy failed is tried again later,
 * waiting longer after each failure, since one missing now can come back; but once the call tracker
 * has said it is gone a few times, it is not asked for again.
 */
export function recordingDue(tries: RecordingTries, now: Date): boolean {
  if (tries.copied) return false
  if (tries.goneAnswers >= goneAnswersBeforeGivingUp) return false
  if (tries.lastFailedAt === null) return true
  return (
    now.getTime() - Date.parse(tries.lastFailedAt) >= retryAfter(tries.failures)
  )
}
