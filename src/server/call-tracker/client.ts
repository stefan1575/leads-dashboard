// The only code that talks to the call tracker. It only reads: every request is a GET, and lint holds that.

export interface ApiAccess {
  apiUrl: string
  apiKey: string
}

/** One answer from the call tracker's API, exactly as received, or why none came. */
export interface Answer {
  request: string
  /** null when the call tracker could not be reached. */
  status: number | null
  contentType: string | null
  body: Uint8Array
  unreachable: string | null
}

function endpoint(access: ApiAccess, path: string): URL {
  const base = access.apiUrl.endsWith('/') ? access.apiUrl : `${access.apiUrl}/`
  return new URL(path, base)
}

async function get(access: ApiAccess, url: URL): Promise<Answer> {
  const request = url.toString()
  try {
    const response = await fetch(request, {
      headers: { authorization: `Bearer ${access.apiKey}` },
    })
    return {
      request,
      status: response.status,
      contentType: response.headers.get('content-type'),
      body: new Uint8Array(await response.arrayBuffer()),
      unreachable: null,
    }
  } catch (error) {
    return {
      request,
      status: null,
      contentType: null,
      body: new Uint8Array(),
      unreachable: error instanceof Error ? error.message : String(error),
    }
  }
}

export function readCompanies(access: ApiAccess): Promise<Answer> {
  return get(access, endpoint(access, 'v1/companies'))
}

export function readNumbers(access: ApiAccess): Promise<Answer> {
  return get(access, endpoint(access, 'v1/numbers'))
}

/** Calls that started at or after `since`, or every call when it's null. */
export function readCalls(
  access: ApiAccess,
  since: string | null,
): Promise<Answer> {
  const url = endpoint(access, 'v1/calls')
  if (since !== null) url.searchParams.set('since', since)
  return get(access, url)
}

/** Texts sent at or after `since`, or every text when it's null. */
export function readTexts(
  access: ApiAccess,
  since: string | null,
): Promise<Answer> {
  const url = endpoint(access, 'v1/texts')
  if (since !== null) url.searchParams.set('since', since)
  return get(access, url)
}

/**
 * A call's recording, from the URL the call tracker gave for it. Only a URL on the call tracker's own
 * address is read, so the API key is never sent anywhere else; for any other it answers null.
 */
export function readRecording(
  access: ApiAccess,
  recordingUrl: string,
): Promise<Answer> | null {
  const url = URL.canParse(recordingUrl) ? new URL(recordingUrl) : null
  if (url?.origin !== endpoint(access, '').origin) return null
  return get(access, url)
}
