// A call's recording: whether the app has a copy, is still waiting for one, or
// has given up because the call tracker no longer has it; and the part of a
// copy a player asks for when it seeks.

/** One refused answer the call tracker gave when asked for a recording. */
export interface RefusedAnswer {
  /** The HTTP status it answered with. */
  httpStatus: number | null
}

/**
 * Statuses that say something about the call tracker as a whole (the key, the
 * rate, the server), not about the recording. They are asked again whatever
 * their number: the recording may well still be there.
 */
const aboutTheApi = (status: number): boolean =>
  status === 401 ||
  status === 403 ||
  status === 408 ||
  status === 429 ||
  status >= 500

/** How many answers that are not a recording (e.g. not audio) the app takes before it stops asking. */
export const unreadableTries = 3

/**
 * Whether the app has stopped asking for a recording: the call tracker has
 * said it is gone (404 or 410), or has answered `unreadableTries` times with
 * something that isn't one. Answers about the API as a whole don't count.
 */
export function recordingGone(answers: ReadonlyArray<RefusedAnswer>): boolean {
  let unreadable = 0
  for (const { httpStatus } of answers) {
    if (httpStatus === 404 || httpStatus === 410) return true
    if (httpStatus !== null && aboutTheApi(httpStatus)) continue
    unreadable += 1
  }
  return unreadable >= unreadableTries
}

/**
 * A call's recording, as its page shows it. `none`: the call has none.
 * `copied`: the app has its own copy, which plays. `waiting`: not copied yet,
 * and asked for again on the next read. `gone`: the call tracker no longer
 * has it, and it isn't asked for again.
 */
export type RecordingState = 'none' | 'copied' | 'waiting' | 'gone'

export function recordingState({
  hasRecording,
  copied,
  refused,
}: {
  hasRecording: boolean
  copied: boolean
  refused: ReadonlyArray<RefusedAnswer>
}): RecordingState {
  if (copied) return 'copied'
  if (!hasRecording) return 'none'
  return recordingGone(refused) ? 'gone' : 'waiting'
}

/** The bytes a request asks for, first and last inclusive. */
export interface ByteRange {
  start: number
  end: number
}

/**
 * The part of a body of `size` bytes a `Range` header asks for: null for the
 * whole body (no header, or one this doesn't read, such as several ranges),
 * 'unsatisfiable' for a range that starts past the end.
 */
export function byteRange(
  header: string | null,
  size: number,
): ByteRange | null | 'unsatisfiable' {
  if (header === null) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (match === null) return null
  const [, from = '', to = ''] = match
  if (from === '' && to === '') return null
  if (from === '') {
    // The last `to` bytes.
    const suffix = Number(to)
    if (suffix === 0) return 'unsatisfiable'
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(from)
  if (start >= size) return 'unsatisfiable'
  const end = to === '' ? size - 1 : Math.min(Number(to), size - 1)
  if (end < start) return null
  return { start, end }
}

/** Where the app serves its copy of a call's recording to its pages. */
export const recordingUrl = (callId: string): string =>
  `/api/recordings/${encodeURIComponent(callId)}`
