// The running app's server side: its database, the call tracker it reads, and
// the timer that reads it. Made once per process, on first use.
//
//   DATA_DIR                 where the database lives (default .data/; `memory` keeps it in memory)
//   CALL_TRACKER_URL         where the call tracker's API is (default http://localhost:4010)
//   CALL_TRACKER_API_KEY     the API key (default fake-api-key)
//   WEBHOOK_SECRET           what the call tracker signs webhooks with (default fake-webhook-secret)
//   CALL_TRACKER_POLL_SECONDS how often the API is read and Health checked (default 180; 0 never)
//   WEBHOOK_GRACE_SECONDS    how long a finished call's webhook may take before Health counts it missing (default 60)

import { createCallTracker } from '#/server/call-tracker'
import { openDatabase } from '#/server/db/database'
import { projectWebhooks } from '#/server/intake/messages'
import { checkHealth } from '#/server/health/health'
import type { CallTracker } from '#/server/call-tracker'
import type { Database } from '#/server/db/database'

export interface App {
  db: Database
  callTracker: CallTracker
  webhookSecret: string
  /**
   * Reads the call tracker and checks Health now. One that is already running
   * is waited for first, so this one's answers are new.
   */
  checkNow: () => Promise<void>
}

async function start(): Promise<App> {
  const env = process.env
  const db = await openDatabase(env.DATA_DIR ?? '.data')
  await projectWebhooks(db)
  const apiKey = env.CALL_TRACKER_API_KEY ?? 'fake-api-key'
  const webhookSecret = env.WEBHOOK_SECRET ?? 'fake-webhook-secret'
  const callTracker = createCallTracker({
    baseUrl: env.CALL_TRACKER_URL ?? 'http://localhost:4010',
    apiKey,
  })
  const healthOptions = {
    secrets: [apiKey, webhookSecret],
    webhookGraceSeconds: Number(env.WEBHOOK_GRACE_SECONDS ?? '60'),
    now: () => new Date(),
  }

  // One read at a time: the timer skips its turn while one runs.
  let running: Promise<void> | null = null
  const read = (): Promise<void> => {
    running ??= checkHealth(db, callTracker, healthOptions)
      .catch((error: unknown) => {
        console.error('Reading the call tracker failed:', error)
      })
      .finally(() => {
        running = null
      })
    return running
  }
  const checkNow = async (): Promise<void> => {
    if (running !== null) await running
    await read()
  }

  const pollSeconds = Number(env.CALL_TRACKER_POLL_SECONDS ?? '180')
  if (pollSeconds > 0) {
    void read()
    setInterval(() => void read(), pollSeconds * 1000).unref()
  }
  return { db, callTracker, webhookSecret, checkNow }
}

// Kept on globalThis so a dev server reloading this module doesn't open a second database.
const holder = globalThis as typeof globalThis & {
  leadsDashboardApp?: Promise<App>
}

export function getApp(): Promise<App> {
  holder.leadsDashboardApp ??= start()
  return holder.leadsDashboardApp
}
