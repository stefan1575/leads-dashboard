import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: [
      'src/**/*.test.{ts,tsx}',
      'fake/**/*.test.ts',
      'test/**/*.test.ts',
    ],
    allowOnly: false,
  },
})
