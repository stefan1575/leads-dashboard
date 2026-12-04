import { createHmac, timingSafeEqual } from 'node:crypto'

/** The signature of a webhook body: hex HMAC-SHA256 with the account's secret. */
export function sign(secret: string, body: string): string {
  return createHmac('sha256', secret).update(body).digest('hex')
}

export function signedBy(
  secret: string,
  body: string,
  signature: string,
): boolean {
  const expected = Buffer.from(sign(secret, body))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}
