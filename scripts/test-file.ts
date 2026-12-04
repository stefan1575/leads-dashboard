// Runs one test file of either kind and writes a JUnit report: node scripts/test-file.ts <file> <junit.xml>
import { relative, resolve } from 'node:path'
import { destroyStack, freePort, freshStack, run, stackEnv } from './stack.ts'

const [given, junit] = process.argv.slice(2)
if (!given || !junit)
  throw new Error('usage: node scripts/test-file.ts <test file> <junit report>')
const report = resolve(junit)
// Both runners take the file as a filter on its path, so it goes in relative and with forward slashes.
const file = relative(process.cwd(), resolve(given)).replaceAll('\\', '/')
const browser = file.startsWith('tests/browser/')

try {
  const stack = freshStack()
  const passed = browser
    ? run('pnpm exec vite build', stackEnv(stack)) &&
      run(`pnpm exec playwright test "${file}" --reporter=list,junit`, {
        ...stackEnv(stack, await freePort()),
        PLAYWRIGHT_JUNIT_OUTPUT_FILE: report,
      })
    : run(
        `pnpm exec vitest run "${file}" --reporter=default --reporter=junit --outputFile.junit="${report}"`,
        stackEnv(stack),
      )
  if (!passed) process.exitCode = 1
} finally {
  destroyStack()
}
