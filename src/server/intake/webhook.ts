// The webhook the call tracker sends each finished call to. Whatever arrives
// is kept; one without the right signature is kept as refused and makes no Message.

import { isSignedBy, signatureHeader } from '#/server/call-tracker'
import { keep } from './deliveries'
import { deriveMessages } from './messages'
import type { Database } from '#/server/db/database'

export const webhookPath = '/api/webhooks/call-tracker'

export async function receiveWebhook(
  db: Database,
  secret: string,
  request: Request,
): Promise<Response> {
  const body = new Uint8Array(await request.arrayBuffer())
  const signature = request.headers.get(signatureHeader)
  const signed = isSignedBy(secret, body, signature)
  const delivery = await keep(db, {
    channel: 'webhook',
    request: `${request.method} ${webhookPath}`,
    httpStatus: null,
    signature,
    body,
    contentType: request.headers.get('content-type'),
    accepted: signed,
    refusal: signed ? null : 'The signature does not match',
  })
  if (!signed) return Response.json({ error: 'Bad signature' }, { status: 401 })
  await deriveMessages(db, delivery)
  return Response.json({ kept: delivery.id })
}
