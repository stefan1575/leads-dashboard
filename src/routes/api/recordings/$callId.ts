import { createFileRoute } from '@tanstack/react-router'

import { getApp } from '#/server/app'
import { recordingResponse } from '#/server/recordings/recordings'

// Inside the staff guard, like every page: a call's recording from the app's
// own copy, a part at a time when the player seeks.
export const Route = createFileRoute('/api/recordings/$callId')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const { db } = await getApp()
        return recordingResponse(db, params.callId, request)
      },
    },
  },
})
