// `npm run fake`: starts the fake call tracker.
//
//   FAKE_PORT            where it listens (default 4010)
//   FAKE_SEED            which made-up world (default 1)
//   CALL_TRACKER_API_KEY the API key it accepts (default fake-api-key)
//   WEBHOOK_URL          where each finished call is sent (default: none)
//   WEBHOOK_SECRET       what webhooks are signed with (default fake-webhook-secret)
//   FAKE_TRICKLE_SECONDS how often something new happens (default 20)
//   FAKE_BREAK           switches to start with, comma separated, e.g. rateLimit,noWebhooks

import { createServer } from 'node:http'

import { createFake, switchNames } from './fake.ts'
import type { SwitchName, Switches } from './fake.ts'

const env = process.env
const port = Number(env.FAKE_PORT ?? '4010')
const seed = Number(env.FAKE_SEED ?? '1')
const trickleSeconds = Number(env.FAKE_TRICKLE_SECONDS ?? '20')

const isSwitch = (name: string): name is SwitchName =>
  switchNames.some((s) => s === name)
const switches: Partial<Switches> = {}
for (const name of (env.FAKE_BREAK ?? '').split(',').filter(Boolean)) {
  if (!isSwitch(name)) {
    throw new Error(
      `FAKE_BREAK: unknown switch ${name}; known: ${switchNames.join(', ')}`,
    )
  }
  switches[name] = true
}

const fake = createFake({
  seed,
  apiKey: env.CALL_TRACKER_API_KEY ?? 'fake-api-key',
  webhookUrl: env.WEBHOOK_URL ?? null,
  webhookSecret: env.WEBHOOK_SECRET ?? 'fake-webhook-secret',
  switches,
})

createServer(fake.handle).listen(port, () => {
  console.log(`Fake call tracker on http://localhost:${String(port)}`)
  console.log(
    `  seed ${String(seed)}: ${String(fake.world.companies.length)} companies, ${String(fake.world.calls.length)} calls, ${String(fake.world.texts.length)} texts`,
  )
  console.log(`  webhooks to ${env.WEBHOOK_URL ?? '(none)'}`)
})

setInterval(() => {
  void fake.tick().then((event) => {
    console.log(`  ${'status' in event ? 'call' : 'text'} ${event.id}`)
  })
}, trickleSeconds * 1000)
