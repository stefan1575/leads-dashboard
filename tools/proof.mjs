// Publishes screenshots for a PR: commits the given files to the orphan branch `proof`, under
// <label>/, and prints Markdown that shows them. Usage: node tools/proof.mjs <label> <file...>
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

const [label, ...files] = process.argv.slice(2)
if (!label || files.length === 0) {
  console.error('usage: node tools/proof.mjs <label> <file...>')
  process.exit(1)
}

/** @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
const git = (args, env) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  }).trim()

const repo = git(['remote', 'get-url', 'origin'])
  .replace(/\.git$/, '')
  .replace(/^git@github\.com:/, 'https://github.com/')
const scratch = mkdtempSync(join(tmpdir(), 'proof-'))
const index = { GIT_INDEX_FILE: join(scratch, 'index') }

try {
  // Another proof may land first: build on the newest `proof` and try again.
  for (let attempt = 1; ; attempt += 1) {
    let parent = ''
    try {
      git([
        'fetch',
        '--quiet',
        'origin',
        '+refs/heads/proof:refs/remotes/origin/proof',
      ])
      parent = git(['rev-parse', 'refs/remotes/origin/proof'])
      git(['read-tree', parent], index)
    } catch {
      git(['read-tree', '--empty'], index)
    }
    const paths = files.map((file) => {
      const path = `${label}/${basename(file)}`
      const blob = git(['hash-object', '-w', file])
      git(
        ['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`],
        index,
      )
      return path
    })
    const tree = git(['write-tree'], index)
    const commit = git([
      'commit-tree',
      tree,
      ...(parent ? ['-p', parent] : []),
      '-m',
      `Proof: ${label}`,
    ])
    try {
      git(['push', '--quiet', 'origin', `${commit}:refs/heads/proof`])
    } catch (error) {
      if (attempt === 3) throw error
      continue
    }
    for (const path of paths)
      console.log(
        `![${basename(path)}](${repo}/blob/${commit}/${path}?raw=true)`,
      )
    break
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
