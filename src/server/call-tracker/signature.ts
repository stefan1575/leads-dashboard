import { createHmac, timingSafeEqual } from 'node:crypto'

/** The header that carries a webhook's signature: hex HMAC-SHA256 of the raw body with the connection's secret. */
export const signatureHeader = 'x-fake-signature'

export function signedBy(
  secret: string,
  body: Uint8Array,
  signature: string,
): boolean {
  const expected = Buffer.from(
    createHmac('sha256', secret).update(body).digest('hex'),
  )
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}
