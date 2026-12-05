import { createFileRoute } from '@tanstack/react-router'
import { recordingOf } from '../../../server/activity.ts'
import { staffRequest } from '../../../server/guard.ts'
import { recordingResponse } from '../../../server/recording-response.ts'

// A call's kept recording, for the player on Activity. Staff only, and only their agency's.
export const Route = createFileRoute('/api/recordings/$messageId')({
  server: {
    middleware: [staffRequest],
    handlers: {
      GET: async ({ request, params, context }) => {
        const recording = await recordingOf(context.db, params.messageId)
        if (!recording) return new Response(null, { status: 404 })
        return recordingResponse(request, recording)
      },
    },
  },
})
