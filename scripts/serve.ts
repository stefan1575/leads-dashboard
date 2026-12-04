// Runs the app against this checkout's own fresh local stack until stopped: node scripts/serve.ts (npm run dev).
// It also starts the fake call tracker with a made-up account, connects one agency to it, and reads it on a schedule.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createAccount } from '../src/fakes/call-tracker/control.ts'
import { startFakeCallTracker } from '../src/fakes/call-tracker/server.ts'
import { systemClock } from '../src/lib/clock.ts'
import { secretDb } from '../src/server/db.ts'
import { readOnSchedule } from '../src/server/intake/schedule.ts'
import { addStaff } from '../src/server/staff.ts'
import { destroyStack, freePort, freshStack, stackEnv } from './stack.ts'

/** How often the app reads the call tracker. */
const readEvery = 60 * 1000

const stack = freshStack()
const port = await freePort()
const env = stackEnv(stack, port)
Object.assign(process.env, env)
const appUrl = `http://127.0.0.1:${String(port)}`

const fake = await startFakeCallTracker()
const db = secretDb()
const agency = await db
  .from('agencies')
  .insert({ name: 'Demo Agency' })
  .select('id')
  .single()
if (agency.error) throw new Error(agency.error.message)
const connectionId = randomUUID()
const keys = await createAccount(fake.url, {
  seed: 'demo',
  now: systemClock.now().toISOString(),
  webhookUrl: `${appUrl}/api/webhooks/call-tracker/${connectionId}`,
  apiKey: 'demo-key',
  webhookSecret: 'demo-secret',
})
const connection = await db.from('call_tracker_connections').insert({
  id: connectionId,
  agency_id: agency.data.id,
  api_url: fake.url,
  api_key: keys.apiKey,
  webhook_secret: keys.webhookSecret,
})
if (connection.error) throw new Error(connection.error.message)

const app = spawn(
  `pnpm exec vite dev --host 127.0.0.1 --port ${String(port)} --strictPort`,
  { shell: true, stdio: 'inherit', env },
)
const stopReading = readOnSchedule(db, systemClock, readEvery)
// A made-up first staff member, as npm run add-staff makes one, so the app can be opened signed in.
const staff = await addStaff(
  db,
  agency.data.id,
  'demo.staff@example.test',
  appUrl,
)
console.log(
  JSON.stringify({
    app: appUrl,
    supabase: stack.url,
    publishableKey: stack.publishableKey,
    secretKey: stack.secretKey,
    agencyId: agency.data.id,
    fake: fake.url,
    fakeApiKey: keys.apiKey,
    signInLink: staff.link,
  }),
)

const stop = () => {
  stopReading()
  app.kill()
  void fake.close()
  destroyStack()
  process.exit()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
app.on('exit', () => {
  stopReading()
  void fake.close()
  destroyStack()
  process.exit()
})
