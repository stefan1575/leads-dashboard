// Serves a kept recording, whole or the part a Range header asks for, so a player can seek in it.

/** The bytes a `Range: bytes=...` header asks for, inclusive; null for the whole file; 'unsatisfiable' when none of it exists. */
export function askedRange(
  header: string | null,
  size: number,
): { start: number; end: number } | null | 'unsatisfiable' {
  if (header === null) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  // A form not understood, such as several ranges, is answered with the whole file, as HTTP allows.
  if (!match) return null
  const [, first = '', last = ''] = match
  if (first === '' && last === '') return null
  if (first === '') {
    const suffix = Number(last)
    if (suffix === 0 || size === 0) return 'unsatisfiable'
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(first)
  if (start >= size) return 'unsatisfiable'
  const end = last === '' ? size - 1 : Math.min(Number(last), size - 1)
  if (end < start) return null
  return { start, end }
}

/** A response with the recording, or the part of it the request's Range header asks for. */
export function recordingResponse(
  request: Request,
  recording: { contentType: string; bytes: Uint8Array },
): Response {
  const size = recording.bytes.length
  const headers = {
    'content-type': recording.contentType,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=3600',
  }
  const range = askedRange(request.headers.get('range'), size)
  if (range === 'unsatisfiable')
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${String(size)}` },
    })
  if (range === null)
    return new Response(recording.bytes.slice(), {
      status: 200,
      headers: { ...headers, 'content-length': String(size) },
    })
  const part = recording.bytes.slice(range.start, range.end + 1)
  return new Response(part, {
    status: 206,
    headers: {
      ...headers,
      'content-length': String(part.length),
      'content-range': `bytes ${String(range.start)}-${String(range.end)}/${String(size)}`,
    },
  })
}
