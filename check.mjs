// The one check: each step in order, stopping at the first failure.
import { spawnSync } from 'node:child_process'

const steps = [
  { name: 'install', command: 'npm ci --no-audit --no-fund' },
  {
    name: 'browser for the browser tests',
    command: 'npx playwright install chromium',
  },
  { name: 'format', command: 'npx prettier --check .' },
  { name: 'types', command: 'npx tsc --noEmit' },
  { name: 'lint', command: 'npx eslint --max-warnings 0' },
  { name: 'unit tests', command: 'npx vitest run' },
  { name: 'build', command: 'npx vite build' },
  { name: 'browser tests', command: 'npx playwright test' },
]

for (const { name, command } of steps) {
  const started = Date.now()
  const { status } = spawnSync(command, { shell: true, stdio: 'inherit' })
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  if (status !== 0) {
    console.log(`FAILED: ${name} (${seconds}s)`)
    process.exit(1)
  }
  console.log(`passed: ${name} (${seconds}s)`)
}
