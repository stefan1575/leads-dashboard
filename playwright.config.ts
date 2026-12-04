import { defineConfig, devices } from '@playwright/test'

const port = process.env['APP_PORT']
if (!port)
  throw new Error(
    'APP_PORT is not set: run browser tests through node scripts/check.ts or node scripts/test-file.ts',
  )
const url = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: true,
  reporter: [['list']],
  use: { baseURL: url },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm exec vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url,
    reuseExistingServer: false,
  },
})
