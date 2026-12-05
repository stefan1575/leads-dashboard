// Runs SQL as the database owner on this checkout's local stack, for a test of what a migration does to existing rows.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)

/**
 * Starting the CLI and docker takes seconds, so a test that calls this passes `sqlTimeout` as its
 * timeout. Processes run asynchronously, so tests sharing the worker keep running meanwhile.
 */
export const sqlTimeout = 60_000

async function databaseContainer(): Promise<string> {
  // pnpm is a .cmd file on Windows, so it runs through the shell.
  const status = await exec('pnpm exec supabase status --output-format json', {
    shell: true,
    encoding: 'utf8',
  })
  const stack = JSON.parse(status.stdout) as { identity?: { id?: string } }
  if (!stack.identity?.id) throw new Error('supabase status named no stack')
  const found = await exec(
    'docker',
    [
      'ps',
      '--quiet',
      '--filter',
      `label=com.supabase.stack=${stack.identity.id}`,
      '--filter',
      'label=com.supabase.service=database',
    ],
    { encoding: 'utf8' },
  )
  const id = found.stdout.trim()
  if (!id) throw new Error('the stack has no database container')
  return id
}

/** Runs `sql` through psql, stopping at the first error, and returns what it printed, unaligned and tuples only. */
export async function ownerSql(sql: string): Promise<string> {
  const id = await databaseContainer()
  return new Promise((resolve, reject) => {
    const child = execFile(
      'docker',
      [
        'exec',
        '-i',
        id,
        'psql',
        '-X',
        '-U',
        'postgres',
        '-d',
        'postgres',
        '-qAt',
        '-v',
        'ON_ERROR_STOP=1',
      ],
      { encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) reject(new Error(`psql failed: ${stderr}`, { cause: error }))
        else resolve(stdout)
      },
    )
    child.stdin?.end(sql)
  })
}
