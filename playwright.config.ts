import { readdirSync } from 'node:fs'

import { defineConfig } from '@playwright/test'

import { e2eDir, fakePort, firstStaff, port } from './e2e/where'

// A test that flips the fake call tracker's switches breaks it for every test
// running beside it, so such a file is named `*.alone.spec.ts` and runs by
// itself: after all the others, and after the one before it.
export const alone = readdirSync('e2e')
  .filter((file) => file.endsWith('.alone.spec.ts'))
  .sort()

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${String(port)}` },
  projects: [
    { name: 'together', testIgnore: /\.alone\.spec\.ts$/ },
    ...alone.map((file, i) => ({
      name: file,
      testMatch: file,
      dependencies: [alone[i - 1] ?? 'together'],
    })),
  ],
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
      // A fresh database in a folder, not in memory: `npm run add-staff`
      // writes the first staff members into it before the app opens it.
      command: 'node tools/e2e-app.mjs',
      url: `http://localhost:${String(port)}/sign-in`,
      reuseExistingServer: false,
      env: {
        E2E_DIR: e2eDir,
        E2E_STAFF: firstStaff.join(','),
        PORT: String(port),
        CALL_TRACKER_URL: `http://localhost:${String(fakePort)}`,
      },
    },
  ],
})
