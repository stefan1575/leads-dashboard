import { createHmac, timingSafeEqual } from 'node:crypto'

/** Whether a webhook's signature header is `sha256=` and the HMAC-SHA256 of its raw body with the shared secret. */
export function isSignedBy(
  secret: string,
  body: Uint8Array,
  header: string | null,
): boolean {
  if (header === null) return false
  const expected = Buffer.from(
    `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
  )
  const given = Buffer.from(header)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
