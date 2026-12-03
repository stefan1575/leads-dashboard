import { configDefaults, defineConfig } from 'vitest/config'

// What git ignores, the unit tests skip too, so only committed tests run.
import { gitIgnored } from './tools/git-ignored.mjs'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: [
      'src/**/*.test.{ts,tsx}',
      'fake/**/*.test.ts',
      'test/**/*.test.ts',
    ],
    exclude: [...configDefaults.exclude, ...gitIgnored],
    allowOnly: false,
  },
})
