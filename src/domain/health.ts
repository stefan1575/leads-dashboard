// Health: which part between the call tracker and the app is broken. The parts are checked in the order
// a request goes through them; the first that fails is failing, the ones before it OK, and the ones after
// it in the same request not reached.

/** Every part, in the order the Health page lists them. */
export const healthParts = [
  'reach',
  'api_key',
  'rate_limit',
  'scheduled_read',
  'recordings',
  'webhook',
  'refused',
] as const

export type HealthPart = (typeof healthParts)[number]

export type HealthStatus = 'ok' | 'failing' | 'not_reached'

export const partNames: Record<HealthPart, string> = {
  reach: 'Reaching the call tracker',
  api_key: 'API key',
  rate_limit: 'Rate limit',
  scheduled_read: 'Scheduled read',
  recordings: 'Recording downloads',
  webhook: 'Webhook’s latest delivery',
  refused: 'Refused deliveries',
}

export const statusNames: Record<HealthStatus, string> = {
  ok: 'OK',
  failing: 'Failing',
  not_reached: 'Not reached',
}

/** What one check found of one part. `keep` leaves a part as its last check found it: this one had nothing to try. */
export interface Finding {
  part: HealthPart
  status: HealthStatus
  message: string | null
  keep?: boolean
}

/** One step of a request: the part it checks, and why it failed, or null when it passed. */
export interface Step {
  part: HealthPart
  failure: string | null
  /** The message to show when it passed. */
  passed?: string | null
}

/** The steps of one request, in order: OK up to the first failure, which fails, and not reached after it. */
export function chain(steps: readonly Step[]): Finding[] {
  let failed = false
  return steps.map((step) => {
    if (failed) return { part: step.part, status: 'not_reached', message: null }
    if (step.failure !== null) {
      failed = true
      return { part: step.part, status: 'failing', message: step.failure }
    }
    return { part: step.part, status: 'ok', message: step.passed ?? null }
  })
}

/** One answer from the call tracker's API, as a read got it. */
export interface ApiAnswer {
  /** What was read: companies, numbers, calls, texts. */
  what: string
  /** The HTTP status; null when the call tracker couldn't be reached. */
  status: number | null
  /** Why the call tracker couldn't be reached, or null. */
  unreachable: string | null
  /** The call tracker's own message in the answer, if it gave one. */
  said: string | null
  /** Why the app refused an answer that came with 200, or null. */
  refusedBecause: string | null
}

function described(answer: ApiAnswer): string {
  const status =
    answer.status === null ? '' : ` answered ${String(answer.status)}`
  return `${answer.what}${status}${answer.said ? `: ${answer.said}` : ''}`
}

/**
 * The parts one read of the API goes through, from its listings: reaching the call tracker, the key it
 * is let in with, the rate limit, then the read's answers themselves.
 */
export function apiFindings(answers: readonly ApiAnswer[]): Finding[] {
  const first = (test: (answer: ApiAnswer) => boolean): ApiAnswer | undefined =>
    answers.find(test)
  const unreachable = first((a) => a.unreachable !== null)
  const refusedKey = first((a) => a.status === 401 || a.status === 403)
  const limited = first((a) => a.status === 429)
  const unread = first((a) => a.status !== 200 || a.refusedBecause !== null)
  return chain([
    {
      part: 'reach',
      failure: unreachable
        ? `${unreachable.what}: ${unreachable.unreachable ?? ''}`
        : null,
    },
    { part: 'api_key', failure: refusedKey ? described(refusedKey) : null },
    { part: 'rate_limit', failure: limited ? described(limited) : null },
    {
      part: 'scheduled_read',
      failure: unread
        ? unread.status === 200
          ? `${unread.what} couldn’t be read: ${unread.refusedBecause ?? ''}`
          : described(unread)
        : null,
      passed: `Read ${answers.map((a) => a.what).join(', ')}`,
    },
  ])
}

/** Whether a read stopped short of its recordings: the API let none of its listings through. */
export function apiStopped(findings: readonly Finding[]): boolean {
  return findings.some(
    (finding) =>
      finding.part !== 'scheduled_read' && finding.status === 'failing',
  )
}

/** One try at downloading a recording in a read. */
export interface RecordingTry {
  callId: string
  status: number | null
  said: string | null
  accepted: boolean
  refusedBecause: string | null
}

/**
 * Recording downloads, after the read's listings. When the read stopped before them, they were not
 * reached; when it tried none, the part stays as its last check found it.
 */
export function recordingFinding(
  apiStoppedShort: boolean,
  tries: readonly RecordingTry[],
): Finding {
  if (apiStoppedShort)
    return { part: 'recordings', status: 'not_reached', message: null }
  const failed = tries.find((each) => !each.accepted)
  if (failed) {
    const answer =
      failed.status === null
        ? (failed.refusedBecause ?? 'unreachable')
        : `answered ${String(failed.status)}${failed.said ? `: ${failed.said}` : ''}`
    const others = tries.filter((each) => !each.accepted).length - 1
    return {
      part: 'recordings',
      status: 'failing',
      message: `Recording of ${failed.callId} ${answer}${others > 0 ? ` (and ${String(others)} more)` : ''}`,
    }
  }
  return {
    part: 'recordings',
    status: 'ok',
    message:
      tries.length === 0
        ? 'No recording to download'
        : `Downloaded ${String(tries.length)} ${tries.length === 1 ? 'recording' : 'recordings'}`,
    keep: tries.length === 0,
  }
}

/** A call the app knows of, with whether any webhook named it. */
export interface KnownCall {
  callId: string
  startedAt: string
  durationSeconds: number
  cameByWebhook: boolean
}

/** A webhook delivery, newest first, with whether it was accepted and why not. */
export interface WebhookDelivery {
  receivedAt: string
  accepted: boolean
  refusedBecause: string | null
}

/** How long after a call ends its webhook may still be on its way. */
export const webhookGraceMs = 5 * 60 * 1000

function endOf(call: KnownCall): number {
  return Date.parse(call.startedAt) + call.durationSeconds * 1000
}

/**
 * The webhook's parts at `now`: whether every call that ended after the newest call a webhook brought,
 * and after `watchedSince`, came by webhook too, then whether the newest webhook was accepted.
 * `watchedSince` is when the webhook was first checked, or null before its first check: calls that ended
 * before it, such as a first read's history, aren't expected to have come by webhook.
 */
export function webhookFindings(
  calls: readonly KnownCall[],
  newest: WebhookDelivery | null,
  watchedSince: Date | null,
  now: Date,
): Finding[] {
  const after = Math.max(
    watchedSince?.getTime() ?? now.getTime(),
    ...calls.filter((call) => call.cameByWebhook).map(endOf),
  )
  const missing = calls
    .filter(
      (call) =>
        !call.cameByWebhook &&
        endOf(call) > after &&
        endOf(call) <= now.getTime() - webhookGraceMs,
    )
    .sort((a, b) => endOf(a) - endOf(b))
  const [firstMissing] = missing
  return chain([
    {
      part: 'webhook',
      failure: firstMissing
        ? `${String(missing.length)} ${missing.length === 1 ? 'call' : 'calls'} came only through the API, the first ${firstMissing.callId} at ${firstMissing.startedAt}`
        : null,
      passed: newest
        ? `Latest at ${newest.receivedAt}`
        : 'No webhook has come yet',
    },
    {
      part: 'refused',
      failure:
        newest && !newest.accepted
          ? `The latest webhook was refused: ${newest.refusedBecause ?? ''}`
          : null,
      passed: newest ? 'The latest webhook was accepted' : null,
    },
  ])
}

/** `text` with every secret in it masked, keeping only its last four characters when it is long enough to. */
export function masked(text: string, secrets: readonly string[]): string {
  return secrets
    .filter((secret) => secret.length > 0)
    .sort((a, b) => b.length - a.length)
    .reduce(
      (result, secret) =>
        result.replaceAll(
          secret,
          secret.length >= 12 ? `••••${secret.slice(-4)}` : '••••',
        ),
      text,
    )
}

/** A part as the Health page shows it. */
export interface HealthRow {
  part: HealthPart
  /** null when the part hasn't been checked yet. */
  status: HealthStatus | null
  message: string | null
  checkedAt: string | null
  failingSince: string | null
}

export interface HealthChange {
  id: number
  part: HealthPart
  at: string
  from: HealthStatus | null
  to: HealthStatus
  message: string | null
}

/** One connection's parts, in the page's order, with any not checked yet. */
export function healthRows(checked: readonly HealthRow[]): HealthRow[] {
  return healthParts.map(
    (part) =>
      checked.find((row) => row.part === part) ?? {
        part,
        status: null,
        message: null,
        checkedAt: null,
        failingSince: null,
      },
  )
}
