// Health: each part of the chain between the call tracker and the app, whether
// it works, and what changed. Plain rules; the time is passed in.

/**
 * The parts, in the order a request meets them. The API's parts come one after
 * another in one request: it must be reached, take the key, not be over its
 * limit, answer what the timed read asks, and then give a recording. A
 * webhook first has to come at all, and then be taken.
 */
export const healthParts = [
  'reach',
  'apiKey',
  'rateLimit',
  'timedRead',
  'recordings',
  'webhook',
  'refused',
] as const
export type HealthPart = (typeof healthParts)[number]

export const partNames: Record<HealthPart, string> = {
  reach: 'Reaching the call tracker',
  apiKey: 'API key',
  rateLimit: 'Rate limit',
  timedRead: 'Timed read',
  recordings: 'Recording downloads',
  webhook: "Webhook's latest delivery",
  refused: 'Refused deliveries',
}

/** The API's parts, in the order one request meets them. */
export const apiChain = [
  'reach',
  'apiKey',
  'rateLimit',
  'timedRead',
  'recordings',
] as const satisfies ReadonlyArray<HealthPart>
/** The webhook's parts, in the order one delivery meets them. */
export const webhookChain = [
  'webhook',
  'refused',
] as const satisfies ReadonlyArray<HealthPart>

/** `notReached`: a part before it failed in the same request, so it wasn't tried. */
export type HealthStatus = 'ok' | 'failing' | 'notReached'

export const statusNames: Record<HealthStatus, string> = {
  ok: 'OK',
  failing: 'Failing',
  notReached: 'Not reached',
}

/** What one check found about one part. */
export interface Finding {
  part: HealthPart
  status: HealthStatus
  /** What it saw, the call tracker's own words where it gave some; secrets masked. */
  message: string
}

/**
 * One request's parts, given the one that failed (or none): those before it
 * are OK, it fails, and those after it are not reached. `ok` gives each
 * part's message when it worked.
 */
export function chainFindings(
  parts: ReadonlyArray<HealthPart>,
  failed: { part: HealthPart; message: string } | null,
  ok: Partial<Record<HealthPart, string>>,
): Array<Finding> {
  const at = failed === null ? parts.length : parts.indexOf(failed.part)
  return parts.map((part, i) =>
    i < at
      ? { part, status: 'ok', message: ok[part] ?? 'OK' }
      : i === at && failed !== null
        ? { part, status: 'failing', message: failed.message }
        : { part, status: 'notReached', message: '' },
  )
}

/** How a request to the API went: no answer at all, or an answer the app kept. */
export type ApiOutcome =
  | { kind: 'unreachable'; message: string }
  | { kind: 'answered'; httpStatus: number; accepted: boolean; message: string }

/** Which of the API's parts an outcome shows failing; null when it worked. */
export function failedApiPart(
  outcome: ApiOutcome,
): { part: HealthPart; message: string } | null {
  if (outcome.kind === 'unreachable')
    return { part: 'reach', message: outcome.message }
  if (outcome.accepted) return null
  const { httpStatus, message } = outcome
  if (httpStatus === 401 || httpStatus === 403)
    return { part: 'apiKey', message }
  if (httpStatus === 429) return { part: 'rateLimit', message }
  return { part: 'timedRead', message }
}

/** A secret shown in part: its first four characters when it is long enough, the rest dots. */
export function maskSecret(secret: string): string {
  const shown = secret.length >= 12 ? 4 : 0
  return secret.slice(0, shown) + '•'.repeat(Math.max(8, secret.length - shown))
}

/** A text with every secret in it masked, cut to a length a row can show. */
export function maskSecrets(
  text: string,
  secrets: ReadonlyArray<string>,
): string {
  let masked = text
  for (const secret of secrets)
    if (secret !== '') masked = masked.replaceAll(secret, maskSecret(secret))
  return masked.length > 300 ? `${masked.slice(0, 299)}…` : masked
}

/** The words of an answer's body: its `error` or `message` when it is JSON with one, otherwise the text. */
export function answerWords(body: string): string {
  try {
    const json: unknown = JSON.parse(body)
    if (typeof json === 'object' && json !== null) {
      const fields = new Map<string, unknown>(Object.entries(json))
      for (const key of ['error', 'message']) {
        const value = fields.get(key)
        if (typeof value === 'string') return value
      }
    }
  } catch {
    // Not JSON: the text itself.
  }
  return body.trim()
}

const calls = (n: number): string => (n === 1 ? '1 call' : `${String(n)} calls`)

/**
 * The webhook's parts. `latest` is the newest webhook that came in, taken or
 * refused. `unannounced` counts the calls the API has listed that finished
 * after it came in (and after the app first heard from the call tracker, and
 * long enough ago that their webhook would have come): calls no webhook
 * brought.
 */
export function webhookFindings({
  latest,
  unannounced,
}: {
  latest: { accepted: boolean; refusal: string | null } | null
  unannounced: number
}): Array<Finding> {
  if (unannounced > 0)
    return chainFindings(
      webhookChain,
      {
        part: 'webhook',
        message:
          latest === null
            ? `No webhook has come in, though the API has listed ${calls(unannounced)} since the app started reading`
            : `The API has listed ${calls(unannounced)} that finished after the latest webhook came in`,
      },
      {},
    )
  return chainFindings(
    webhookChain,
    latest === null || latest.accepted
      ? null
      : {
          part: 'refused',
          message: `The latest webhook was refused: ${latest.refusal ?? 'no reason given'}`,
        },
    {
      webhook:
        latest === null
          ? 'No call has finished since the app started reading'
          : 'Every call the API has listed came by webhook too',
      refused: 'The latest webhook was taken',
    },
  )
}

/** A part as Health shows it, and as it is kept between checks. */
export interface PartState {
  part: HealthPart
  status: HealthStatus
  /** When it was last tried; a part not reached keeps the time it was last tried. */
  checkedAt: Date | null
  message: string
  /** While failing, since when; null otherwise. */
  since: Date | null
}

/** A change of a part's status, as Recent changes lists it. */
export interface StatusChange {
  part: HealthPart
  at: Date
  /** Null when the part had never been checked. */
  from: HealthStatus | null
  to: HealthStatus
  message: string
}

/**
 * A part's state after a check found `finding` at `now`, and the change of
 * status it made, if any. A part first found OK is no change worth listing.
 */
export function nextState(
  previous: PartState | undefined,
  finding: Finding,
  now: Date,
): { state: PartState; change: StatusChange | null } {
  const { part, status, message } = finding
  const state: PartState =
    status === 'notReached'
      ? {
          part,
          status,
          checkedAt: previous?.checkedAt ?? null,
          message: previous?.message ?? '',
          since: null,
        }
      : {
          part,
          status,
          checkedAt: now,
          message,
          since:
            status === 'ok'
              ? null
              : previous?.status === 'failing'
                ? previous.since
                : now,
        }
  const from = previous?.status ?? null
  const change =
    from === status || (from === null && status === 'ok')
      ? null
      : { part, at: now, from, to: status, message }
  return { state, change }
}

/** Whether Health shows its red mark: some part is failing. */
export const anyFailing = (states: ReadonlyArray<{ status: HealthStatus }>) =>
  states.some((state) => state.status === 'failing')
