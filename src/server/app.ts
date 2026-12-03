// The running app's server side: its database, the call tracker it reads, and
// the timer that reads it. Made once per process, on first use.
//
//   DATA_DIR                 where the database lives (default .data/; `memory` keeps it in memory)
//   CALL_TRACKER_URL         where the call tracker's API is (default http://localhost:4010)
//   CALL_TRACKER_API_KEY     the API key (default fake-api-key)
//   WEBHOOK_SECRET           what the call tracker signs webhooks with (default fake-webhook-secret)
//   CALL_TRACKER_POLL_SECONDS how often the API is read (default 180; 0 never)

import { createCallTracker } from '#/server/call-tracker'
import { openDatabase } from '#/server/db/database'
import { projectWebhooks } from '#/server/intake/messages'
import { pollOnce } from '#/server/intake/poll'
import type { CallTracker } from '#/server/call-tracker'
import type { Database } from '#/server/db/database'

export interface App {
  db: Database
  callTracker: CallTracker
  webhookSecret: string
}

async function start(): Promise<App> {
  const env = process.env
  const db = await openDatabase(env.DATA_DIR ?? '.data')
  await projectWebhooks(db)
  const callTracker = createCallTracker({
    baseUrl: env.CALL_TRACKER_URL ?? 'http://localhost:4010',
    apiKey: env.CALL_TRACKER_API_KEY ?? 'fake-api-key',
  })
  const app: App = {
    db,
    callTracker,
    webhookSecret: env.WEBHOOK_SECRET ?? 'fake-webhook-secret',
  }
  const pollSeconds = Number(env.CALL_TRACKER_POLL_SECONDS ?? '180')
  if (pollSeconds > 0) {
    let polling = false
    const poll = (): void => {
      if (polling) return
      polling = true
      pollOnce(db, callTracker)
        .catch((error: unknown) => {
          console.error('Reading the call tracker failed:', error)
        })
        .finally(() => {
          polling = false
        })
    }
    poll()
    setInterval(poll, pollSeconds * 1000).unref()
  }
  return app
}

// Kept on globalThis so a dev server reloading this module doesn't open a second database.
const holder = globalThis as typeof globalThis & {
  leadsDashboardApp?: Promise<App>
}

export function getApp(): Promise<App> {
  holder.leadsDashboardApp ??= start()
  return holder.leadsDashboardApp
}
