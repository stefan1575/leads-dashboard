// What git ignores, as globs the tools can skip: a name with no slash but at
// its end matches at any depth, as it does for git.

import { readFileSync } from 'node:fs'

export const gitIgnored = readFileSync(
  new URL('../.gitignore', import.meta.url),
  'utf8',
)
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'))
  .map((line) => {
    const name = line.replace(/\/$/, '')
    return name.startsWith('/')
      ? name.slice(1)
      : name.includes('/')
        ? name
        : `**/${name}`
  })
