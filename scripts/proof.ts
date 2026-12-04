// Commits screenshots to the orphan branch `proof` on origin and prints Markdown for a PR:
// node scripts/proof.ts <file.png>...
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

const files = process.argv.slice(2)
if (!files.length) throw new Error('usage: node scripts/proof.ts <file.png>...')

const git = (args: string[], env: NodeJS.ProcessEnv = process.env) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()

const remote = git(['remote', 'get-url', 'origin'])
const repo = /github\.com[:/](.+?)(\.git)?$/.exec(remote)?.[1]
if (!repo) throw new Error(`origin is not a GitHub repo: ${remote}`)
const folder = git(['rev-parse', '--short=12', 'HEAD'])

function publish(): string {
  let parent: string | undefined
  try {
    git(['fetch', '--quiet', 'origin', 'refs/heads/proof'])
    parent = git(['rev-parse', 'FETCH_HEAD'])
  } catch {
    parent = undefined
  }
  const scratch = mkdtempSync(join(tmpdir(), 'proof-'))
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index') }
    if (parent) git(['read-tree', parent], env)
    else git(['read-tree', '--empty'], env)
    for (const file of files) {
      const blob = git(['hash-object', '-w', file])
      git(
        [
          'update-index',
          '--add',
          '--cacheinfo',
          `100644,${blob},${folder}/${basename(file)}`,
        ],
        env,
      )
    }
    const tree = git(['write-tree'], env)
    const commit = git([
      'commit-tree',
      tree,
      ...(parent ? ['-p', parent] : []),
      '-m',
      `Screenshots for ${folder}`,
    ])
    git(['push', '--quiet', 'origin', `${commit}:refs/heads/proof`])
    return commit
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

const commit = publish()
for (const file of files) {
  const name = basename(file)
  console.log(
    `![${name}](https://github.com/${repo}/blob/${commit}/${folder}/${name}?raw=true)`,
  )
}
