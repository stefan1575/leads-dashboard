// The types checked are the committed files': a file git ignores, such as one
// left behind in test output, is never type-checked by the check.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { afterAll, expect, test } from 'vitest'

import { gitIgnored } from '../tools/git-ignored.mjs'

const strayFolder = 'test/test-results/stray-types'

afterAll(() => {
  rmSync(strayFolder, { recursive: true, force: true })
})

function tsconfig(): { exclude: unknown; fileNames: Array<string> } {
  const read = ts.readConfigFile('tsconfig.json', (file) =>
    ts.sys.readFile(file),
  )
  if (read.error !== undefined)
    throw new Error(
      ts.flattenDiagnosticMessageText(read.error.messageText, ' '),
    )
  const config: unknown = read.config
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, process.cwd())
  const exclude =
    typeof config === 'object' && config !== null && 'exclude' in config
      ? config.exclude
      : undefined
  return {
    exclude,
    fileNames: parsed.fileNames.map((f) => f.replaceAll(path.sep, '/')),
  }
}

test('tsconfig skips everything git ignores', () => {
  expect(tsconfig().exclude).toEqual(gitIgnored)
})

test('a file git ignores is not type-checked', () => {
  mkdirSync(strayFolder, { recursive: true })
  writeFileSync(`${strayFolder}/stray.ts`, `export const x: number = 'no'\n`)
  const { fileNames } = tsconfig()
  expect(fileNames.some((f) => f.endsWith('/test/intake.test.ts'))).toBe(true)
  expect(fileNames.filter((f) => f.includes('/test-results/'))).toEqual([])
})
