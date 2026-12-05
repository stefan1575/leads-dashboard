// The call tracker's webhook. It is outside the staff guard: the signature is checked instead, with the
// secret of the connection the address names, and the delivery lands in that connection's agency.
import { systemClock } from '../../lib/clock.ts'
import type { Db } from '../../lib/db.ts'
import { signatureHeader, signedBy } from '../call-tracker/signature.ts'
import { webhookCall } from '../call-tracker/wire.ts'
import { secretDb } from '../db.ts'
import { findConnection, take } from './deliveries.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function receiveWebhook(
  db: Db,
  connectionId: string,
  request: Request,
  now: Date,
): Promise<Response> {
  const connection = uuid.test(connectionId)
    ? await findConnection(db, connectionId)
    : null
  if (!connection)
    return Response.json({ error: 'no such connection' }, { status: 404 })
  const body = new Uint8Array(await request.arrayBuffer())
  const signature = request.headers.get(signatureHeader)
  const signatureProblem =
    signature === null
      ? 'no signature'
      : signedBy(connection.webhookSecret, body, signature)
        ? null
        : 'wrong signature'
  // The call it carries is named even when it is refused, so Health can tell which calls came by webhook.
  const carried = webhookCall(body)
  const stored = await take(db, {
    connection,
    receivedAt: now,
    channel: 'webhook',
    kind: 'call.completed',
    about: carried.ok ? carried.value.id : null,
    request: new URL(request.url).pathname,
    status: null,
    contentType: request.headers.get('content-type'),
    signature,
    body,
    refusedBecause: signatureProblem,
  })
  if (stored.accepted) return Response.json({ kept: stored.id })
  return Response.json(
    { kept: stored.id, refused: stored.refusedBecause },
    { status: signatureProblem ? 401 : 400 },
  )
}

/** The webhook as the app serves it: with the secret key, at the clock's time. */
export function serveWebhook(
  connectionId: string,
  request: Request,
): Promise<Response> {
  return receiveWebhook(secretDb(), connectionId, request, systemClock.now())
}
