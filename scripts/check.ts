// The one check: node scripts/check.ts. Runs every step in order and stops at the first failure, naming it.
import { generatedTypes, committedTypes, typesFile } from './db-types.ts'
import { destroyStack, freePort, freshStack, run, stackEnv } from './stack.ts'
import type { Stack } from './stack.ts'

type Step = [name: string, ok: (stack: Stack) => boolean | Promise<boolean>]

const steps: Step[] = [
  ['format', () => run('pnpm exec prettier --check .')],
  [
    'database types',
    async () => {
      if ((await generatedTypes()) === committedTypes()) return true
      console.error(
        `${typesFile} is out of date with supabase/migrations: run node scripts/db-types.ts`,
      )
      return false
    },
  ],
  ['types', () => run('pnpm exec tsc --noEmit -p tsconfig.json')],
  ['lint', () => run('pnpm exec eslint --max-warnings 0 .')],
  ['unit tests', (stack) => run('pnpm exec vitest run', stackEnv(stack))],
  ['build', (stack) => run('pnpm exec vite build', stackEnv(stack))],
  [
    'browser tests',
    async (stack) =>
      run('pnpm exec playwright test', stackEnv(stack, await freePort())),
  ],
]

async function check(): Promise<string | undefined> {
  if (!run('pnpm install --frozen-lockfile')) return 'install'
  if (!run('pnpm exec playwright install chromium')) return 'install'
  try {
    let stack: Stack
    try {
      stack = freshStack()
    } catch (error) {
      console.error(error)
      return 'database'
    }
    for (const [name, ok] of steps) {
      console.log(`\ncheck: ${name}`)
      if (!(await ok(stack))) return name
    }
    return undefined
  } finally {
    destroyStack()
  }
}

const failed = await check()
if (failed) {
  console.error(`\ncheck failed at: ${failed}`)
  process.exitCode = 1
} else {
  console.log('\ncheck passed')
}
