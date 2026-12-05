// A database of a test's own on this checkout's local stack, for a test of what a migration does to existing rows.
//
// A migration changes tables, and changing a table locks it until the change ends, so a migration run in
// the stack's own database makes every other test that reads or writes those tables wait on it. A test
// that runs SQL as the database owner therefore gets a database nobody else uses: the stack's auth schema,
// the migrations before the one it tests, and its own rows. There is no way to run owner SQL in the
// database the app and the other tests use.
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import type { OnFinished } from './fake-call-tracker.ts'

const exec = promisify(execFile)
const migrations = 'supabase/migrations'

/**
 * Starting the CLI and docker and building the database take seconds, so a test that calls
 * `databaseBefore` passes this as its timeout. Processes run asynchronously, so tests sharing the
 * worker keep running meanwhile.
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

/** Runs `sql` through psql in the container as `user` on `database`, stopping at the first error; returns what it printed, unaligned and tuples only. */
function psql(
  container: string,
  user: string,
  database: string,
  sql: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'docker',
      [
        'exec',
        '-i',
        container,
        'psql',
        '-X',
        '-U',
        user,
        '-d',
        database,
        '-qAt',
        '-v',
        'ON_ERROR_STOP=1',
      ],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) reject(new Error(`psql failed: ${stderr}`, { cause: error }))
        else resolve(stdout)
      },
    )
    child.stdin?.end(sql)
  })
}

export interface OwnDatabase {
  /** Runs `sql` as the database owner, stopping at the first error, and returns what it printed, unaligned and tuples only. */
  sql: (sql: string) => Promise<string>
  /** Applies the migration file `name` from supabase/migrations, as the stack applied it. */
  migrate: (name: string) => Promise<void>
}

/**
 * A new database on the stack's server that only this test uses, with the stack's auth schema and every
 * migration before `migration` applied; dropped when the test ends.
 */
export async function databaseBefore(
  onFinished: OnFinished,
  migration: string,
): Promise<OwnDatabase> {
  const names = readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort()
  if (!names.includes(migration))
    throw new Error(`${migrations} has no ${migration}`)
  const container = await databaseContainer()
  const database = `test_${randomUUID().replaceAll('-', '')}`
  await psql(
    container,
    'supabase_admin',
    'postgres',
    `create database ${database} owner postgres;`,
  )
  onFinished(async () => {
    await psql(
      container,
      'supabase_admin',
      'postgres',
      `drop database ${database} with (force);`,
    )
  })
  const auth = await exec(
    'docker',
    [
      'exec',
      container,
      'pg_dump',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '--schema-only',
      '--schema=auth',
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  await psql(container, 'supabase_admin', database, auth.stdout)
  const sql = (text: string): Promise<string> =>
    psql(container, 'postgres', database, text)
  const migrate = async (name: string): Promise<void> => {
    await sql(readFileSync(`${migrations}/${name}`, 'utf8'))
  }
  for (const name of names.filter((each) => each < migration))
    await migrate(name)
  return { sql, migrate }
}
