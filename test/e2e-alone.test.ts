// A browser test that flips the fake call tracker's switches breaks it for
// every test beside it: the Activity test once read texts while the Health
// test refused the API key, and got a 401. Such a test runs alone.

import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'

import config, { alone } from '../playwright.config'

const flipsSwitches = readdirSync('e2e')
  .filter((file) => file.endsWith('.spec.ts'))
  .filter((file) =>
    readFileSync(`e2e/${file}`, 'utf8').includes('/control/switches'),
  )

test('some browser test flips a switch, so this test means something', () => {
  expect(flipsSwitches.length).toBeGreaterThan(0)
})

test('every browser test that flips a switch is named to run alone', () => {
  expect(flipsSwitches.filter((file) => !alone.includes(file))).toEqual([])
})

test('the tests that run alone run one at a time, after all the others', () => {
  const projects = config.projects ?? []
  const together = projects.find((p) => p.name === 'together')
  expect(together?.testIgnore).toBeInstanceOf(RegExp)
  for (const file of alone)
    expect((together?.testIgnore as RegExp).test(file)).toBe(true)
  let before = 'together'
  for (const file of alone) {
    const project = projects.find((p) => p.name === file)
    expect(project?.testMatch).toBe(file)
    expect(project?.dependencies).toEqual([before])
    before = file
  }
  expect(projects).toHaveLength(alone.length + 1)
})
