import { spawn } from 'node:child_process'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'
import type {
  AccountKeys,
  Call,
  Text,
  TrackingNumber,
} from '../../src/fakes/call-tracker/types.ts'

const main = 'src/fakes/call-tracker/main.ts'
const run = promisify(execFile)

/** Starts the fake as `npm run fake` does, on a free port, and stops it when the test ends. */
async function startCommand(
  onTestFinished: (cleanup: () => void) => void,
): Promise<AccountKeys & { url: string }> {
  const child = spawn(process.execPath, [main, '--port', '0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  onTestFinished(() => {
    child.kill()
  })
  const [line] = (await once(
    createInterface({ input: child.stdout }),
    'line',
  )) as [string]
  return JSON.parse(line) as AccountKeys & { url: string }
}

async function list<T>(
  url: string,
  apiKey: string,
  name: string,
): Promise<T[]> {
  const response = await fetch(`${url}/v1/${name}`, {
    headers: { authorization: `Bearer ${apiKey}` },
  })
  return ((await response.json()) as Record<string, T[]>)[name] ?? []
}

test('npm run fake starts the fake with a made-up account, and a person adds a call and a text to it with a command', async ({
  onTestFinished,
}) => {
  const started = await startCommand(onTestFinished)
  const [number] = await list<TrackingNumber>(
    started.url,
    started.apiKey,
    'numbers',
  )
  if (!number) throw new Error('the account has no numbers')
  const calls = await list<Call>(started.url, started.apiKey, 'calls')
  const texts = await list<Text>(started.url, started.apiKey, 'texts')
  expect(calls).not.toEqual([])
  expect(texts).not.toEqual([])

  const account = [
    '--url',
    started.url,
    '--key',
    started.apiKey,
    '--number',
    number.number,
  ]
  await run(process.execPath, [
    main,
    'call',
    ...account,
    '--customer',
    '+19195550123',
    '--missed',
  ])
  await run(process.execPath, [
    main,
    'text',
    ...account,
    '--customer',
    '+19195550123',
    '--body',
    'Please call me back',
  ])

  const [addedCall] = (
    await list<Call>(started.url, started.apiKey, 'calls')
  ).slice(calls.length)
  const [addedText] = (
    await list<Text>(started.url, started.apiKey, 'texts')
  ).slice(texts.length)
  expect(addedCall).toMatchObject({
    customerNumber: '+19195550123',
    status: 'missed',
    trackingNumber: number.number,
  })
  expect(addedText).toMatchObject({
    customerNumber: '+19195550123',
    body: 'Please call me back',
    direction: 'inbound',
  })
})
