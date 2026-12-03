import { createFileRoute } from '@tanstack/react-router'

import { getApp } from '#/server/app'
import { receiveWebhook } from '#/server/intake/webhook'

// Outside the staff guard: the call tracker's signature is checked instead.
export const Route = createFileRoute('/api/webhooks/call-tracker')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { db, webhookSecret } = await getApp()
        return receiveWebhook(db, webhookSecret, request)
      },
    },
  },
})
