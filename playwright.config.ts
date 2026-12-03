import { createHash } from 'node:crypto'

import { defineConfig } from '@playwright/test'

// Ports of this checkout's own, so two checkouts can run the browser tests at once.
const port =
  20000 +
  (createHash('sha256').update(process.cwd()).digest().readUInt16BE(0) % 20000)
const fakePort = port + 1

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${String(port)}` },
  webServer: [
    {
      command: 'node fake/call-tracker/main.ts',
      url: `http://localhost:${String(fakePort)}/control`,
      reuseExistingServer: false,
      env: {
        FAKE_PORT: String(fakePort),
        FAKE_TRICKLE_SECONDS: '3',
        WEBHOOK_URL: `http://localhost:${String(port)}/api/webhooks/call-tracker`,
      },
    },
    {
      command: `npx vite dev --port ${String(port)} --strictPort`,
      url: `http://localhost:${String(port)}`,
      reuseExistingServer: false,
      env: {
        DATA_DIR: 'memory',
        CALL_TRACKER_URL: `http://localhost:${String(fakePort)}`,
      },
    },
  ],
})
