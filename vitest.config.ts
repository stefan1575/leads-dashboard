import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    sequence: { shuffle: true, concurrent: true },
    // Every test shares one local stack, whose auth server reaches its database through a pool of two
    // connections. More tests at once than it serves only queue there, so each waits on the others'
    // users instead of its own: run as many at once as the stack serves, still shuffled and overlapping.
    maxWorkers: 3,
    maxConcurrency: 2,
  },
})
