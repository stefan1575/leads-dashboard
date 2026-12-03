// The unit tests are the committed ones: a test file git ignores, such as one
// left behind in test output, is never run by the check.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { createVitest } from 'vitest/node'

const strayFolder = 'test/test-results/stray'

afterAll(() => {
  rmSync(strayFolder, { recursive: true, force: true })
})

test('a test file git ignores is not run', async () => {
  mkdirSync(strayFolder, { recursive: true })
  writeFileSync(
    `${strayFolder}/stray.test.ts`,
    `import { test } from 'vitest'\ntest('stray', () => {})\n`,
  )
  const vitest = await createVitest('test', { watch: false })
  try {
    const files = (await vitest.globTestSpecifications()).map((s) =>
      s.moduleId.replaceAll(path.sep, '/'),
    )
    expect(files.some((f) => f.endsWith('/test/intake.test.ts'))).toBe(true)
    expect(files.filter((f) => f.includes('/test-results/'))).toEqual([])
  } finally {
    await vitest.close()
  }
}, 30_000)
