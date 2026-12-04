import { createFileRoute } from '@tanstack/react-router'
import { serveWebhook } from '../../../server/intake/webhook.ts'

// Outside the staff guard: the call tracker's signature is checked instead.
export const Route = createFileRoute(
  '/api/webhooks/call-tracker/$connectionId',
)({
  server: {
    handlers: {
      POST: ({ request, params }) => serveWebhook(params.connectionId, request),
    },
  },
})
