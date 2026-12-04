// The only code that talks to the call tracker. It only reads: every request
// it makes is a GET, and it has no function that changes anything there.

export interface CallTrackerOptions {
  /** Where the call tracker's API is, e.g. http://localhost:4010. */
  baseUrl: string
  apiKey: string
}

/** One answer from the API, exactly as received. */
export interface Answer {
  /** What was asked, e.g. `GET /v1/calls?since=…&page=1`. */
  request: string
  status: number
  contentType: string
  bytes: Uint8Array
}

/** The call tracker gave no answer at all: it couldn't be reached, or closed the connection. */
export class CallTrackerUnreachable extends Error {
  constructor(request: string, cause: unknown) {
    const reason =
      cause instanceof Error
        ? cause.cause instanceof Error
          ? `${cause.message}: ${cause.cause.message}`
          : cause.message
        : String(cause)
    super(`${request} got no answer: ${reason}`, { cause })
  }
}

/** Where one call is read from. */
export const callPath = (callId: string): string =>
  `/v1/calls/${encodeURIComponent(callId)}`

/** Where a call's recording is read from. */
export const recordingPath = (callId: string): string =>
  `/v1/recordings/${encodeURIComponent(callId)}`

export interface CallTracker {
  companies: () => Promise<Answer>
  numbers: () => Promise<Answer>
  /** Calls that finished after `since`, oldest first. */
  calls: (since: string | null, page: number) => Promise<Answer>
  /** Texts sent after `since`. */
  texts: (since: string | null, page: number) => Promise<Answer>
  /** One call, by its id. */
  call: (callId: string) => Promise<Answer>
  recording: (callId: string) => Promise<Answer>
}

export function createCallTracker(options: CallTrackerOptions): CallTracker {
  const read = async (
    path: string,
    query: Record<string, string | null> = {},
  ): Promise<Answer> => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (value !== null) params.set(key, value)
    }
    const search = params.size > 0 ? `?${params.toString()}` : ''
    const request = `GET ${path}${search}`
    try {
      const response = await fetch(new URL(path + search, options.baseUrl), {
        method: 'GET',
        headers: { authorization: `Bearer ${options.apiKey}` },
      })
      return {
        request,
        status: response.status,
        contentType: response.headers.get('content-type') ?? '',
        bytes: new Uint8Array(await response.arrayBuffer()),
      }
    } catch (error) {
      throw new CallTrackerUnreachable(request, error)
    }
  }

  return {
    companies: () => read('/v1/companies'),
    numbers: () => read('/v1/numbers'),
    calls: (since, page) => read('/v1/calls', { since, page: String(page) }),
    texts: (since, page) => read('/v1/texts', { since, page: String(page) }),
    call: (callId) => read(callPath(callId)),
    recording: (callId) => read(recordingPath(callId)),
  }
}
