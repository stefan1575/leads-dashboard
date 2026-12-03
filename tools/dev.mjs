// `npm run dev`: the app on port 3000 and the fake call tracker on port 4010,
// which sends each finished call to the app's webhook. Ctrl+C stops both.
import { spawn } from 'node:child_process'

const appPort = process.env.PORT ?? '3000'
const fakePort = process.env.FAKE_PORT ?? '4010'

const children = [
  spawn('node fake/call-tracker/main.ts', {
    shell: true,
    stdio: 'inherit',
    env: {
      ...process.env,
      FAKE_PORT: fakePort,
      WEBHOOK_URL: `http://localhost:${appPort}/api/webhooks/call-tracker`,
    },
  }),
  spawn(`npx vite dev --port ${appPort} --strictPort`, {
    shell: true,
    stdio: 'inherit',
    env: {
      ...process.env,
      CALL_TRACKER_URL: `http://localhost:${fakePort}`,
    },
  }),
]

const stop = () => {
  for (const child of children) child.kill()
}
for (const child of children) {
  child.on('exit', (code) => {
    stop()
    process.exitCode = code ?? 0
  })
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

// Open the app's server side once it is up, so it starts reading the call tracker right away.
const warmUp = async () => {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      await fetch(`http://localhost:${appPort}/deliveries`)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
}
void warmUp()
