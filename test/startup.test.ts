// The app started as `npm run dev` starts it: the first request, from nobody
// signed in, starts reading the call tracker on schedule.

import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { expect, test } from 'vitest'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'

const listen = (server: Server): Promise<number> =>
  new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port)
    })
  })

test('an anonymous first request starts reading the call tracker', async () => {
  let reads = 0
  const tracker = createServer((_req, res) => {
    reads++
    res.setHeader('Content-Type', 'application/json')
    res.end('[]')
  })
  const trackerPort = await listen(tracker)
  const finder = createServer()
  const port = await listen(finder)
  await new Promise((resolve) => finder.close(resolve))

  const app = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'dev',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--strictPort',
    ],
    {
      env: {
        ...process.env,
        DATA_DIR: 'memory',
        CALL_TRACKER_URL: `http://127.0.0.1:${String(trackerPort)}`,
        CALL_TRACKER_POLL_SECONDS: '1',
      },
      stdio: 'ignore',
    },
  )
  try {
    let page: Response | undefined
    for (let i = 0; i < 120 && page === undefined; i++) {
      page = await fetch(`http://127.0.0.1:${String(port)}/deliveries`).catch(
        () => undefined,
      )
      if (page === undefined) await wait(250)
    }
    expect(page?.url).toContain('/sign-in')
    await page?.text()
    await expect.poll(() => reads, { timeout: 15_000 }).toBeGreaterThan(0)
  } finally {
    app.kill()
    tracker.close()
  }
}, 60_000)
