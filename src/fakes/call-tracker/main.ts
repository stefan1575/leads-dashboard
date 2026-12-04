// npm run fake: starts the fake call tracker with one made-up account.
// npm run fake -- call --key <api key> --number <tracking number> --customer <number> [--missed] [--outbound]
// npm run fake -- text --key <api key> --number <tracking number> --customer <number> --body <text> [--outbound]
import { parseArgs } from 'node:util'
import { systemClock } from '../../lib/clock.ts'
import { addCall, addText, createAccount } from './control.ts'
import { startFakeCallTracker } from './server.ts'

const defaultUrl = 'http://127.0.0.1:4010'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '4010' },
    seed: { type: 'string', default: 'demo' },
    webhook: { type: 'string' },
    url: { type: 'string', default: defaultUrl },
    key: { type: 'string', default: 'demo-key' },
    number: { type: 'string' },
    customer: { type: 'string' },
    name: { type: 'string' },
    body: { type: 'string' },
    duration: { type: 'string' },
    missed: { type: 'boolean', default: false },
    outbound: { type: 'boolean', default: false },
  },
})

function required(value: string | undefined, flag: string): string {
  if (!value) throw new Error(`--${flag} is needed`)
  return value
}

const command = positionals[0] ?? 'serve'
const now = systemClock.now().toISOString()
const direction = values.outbound ? 'outbound' : 'inbound'

if (command === 'serve') {
  const fake = await startFakeCallTracker(Number(values.port))
  const keys = await createAccount(fake.url, {
    seed: values.seed,
    now,
    webhookUrl: values.webhook ?? null,
    apiKey: 'demo-key',
    webhookSecret: 'demo-secret',
  })
  console.log(JSON.stringify({ url: fake.url, ...keys }))
  console.error(
    `Fake call tracker on ${fake.url}. List its numbers with: curl -H "Authorization: Bearer ${keys.apiKey}" ${fake.url}/v1/numbers`,
  )
} else if (command === 'call') {
  const added = await addCall(values.url, values.key, {
    trackingNumber: required(values.number, 'number'),
    customerNumber: required(values.customer, 'customer'),
    customerName: values.name ?? null,
    direction,
    status: values.missed ? 'missed' : 'answered',
    startedAt: now,
    ...(values.duration ? { durationSeconds: Number(values.duration) } : {}),
  })
  console.log(JSON.stringify(added))
} else if (command === 'text') {
  const added = await addText(values.url, values.key, {
    trackingNumber: required(values.number, 'number'),
    customerNumber: required(values.customer, 'customer'),
    customerName: values.name ?? null,
    direction,
    body: required(values.body, 'body'),
    sentAt: now,
  })
  console.log(JSON.stringify(added))
} else {
  throw new Error(`unknown command ${command}: use serve, call or text`)
}
