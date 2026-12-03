// The app for the browser tests. Before it starts, `npm run add-staff` makes
// the first staff members on a fresh database, as a person setting the app up
// would, and their links are kept for the tests in <E2E_DIR>/links.json.
//
//   E2E_DIR     a folder of the tests' own, emptied first
//   E2E_STAFF   the emails, separated by commas
//   PORT        the app's port
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.env.E2E_DIR
const port = process.env.PORT
if (dir === undefined || port === undefined) {
  console.error('E2E_DIR and PORT are needed')
  process.exit(1)
}
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
const env = {
  ...process.env,
  DATA_DIR: join(dir, 'data'),
  APP_URL: `http://localhost:${port}`,
}

/** @type {Record<string, string>} */
const links = {}
for (const email of (process.env.E2E_STAFF ?? '').split(',')) {
  const made = spawnSync(process.execPath, ['tools/add-staff.mjs', email], {
    env,
    encoding: 'utf8',
  })
  const link = made.stdout.trim().split('\n').at(-1)
  if (made.status !== 0 || link === undefined) {
    console.error(made.stderr)
    process.exit(1)
  }
  links[email] = link
}
writeFileSync(join(dir, 'links.json'), JSON.stringify(links, null, 2))

const app = spawn(`npx vite dev --port ${port} --strictPort`, {
  shell: true,
  stdio: 'inherit',
  env,
})
app.on('exit', (code) => {
  process.exitCode = code ?? 0
})
const stop = () => {
  app.kill()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
