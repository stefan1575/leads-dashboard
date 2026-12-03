import { createHash } from 'node:crypto'

import { defineConfig } from '@playwright/test'

// A port of this checkout's own, so two checkouts can run the browser tests at once.
const port =
  20000 +
  (createHash('sha256').update(process.cwd()).digest().readUInt16BE(0) % 20000)

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${String(port)}` },
  webServer: {
    command: `npx vite dev --port ${String(port)} --strictPort`,
    url: `http://localhost:${String(port)}`,
    reuseExistingServer: false,
  },
})
