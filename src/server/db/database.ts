// The app's database: Postgres run in-process by PGlite. Its files live in the
// folder DATA_DIR names (default `.data/`); DATA_DIR=memory keeps it in memory.
//
// PGlite is one process's database: two processes writing the same folder
// would ruin it. So a process that opens the folder holds `<folder>.lock`
// until it closes it or exits, and another process is refused meanwhile.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'

import * as schema from './schema'

export type Database = ReturnType<typeof drizzle<typeof schema>>

export class DatabaseInUse extends Error {
  constructor(dataDir: string, pid: number) {
    super(
      `The database in ${dataDir} is open in another process (pid ${String(pid)}). Stop it first, e.g. the app's dev server.`,
    )
  }
}

const isRunning = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM: it runs, as someone else.
    return error instanceof Error && 'code' in error && error.code === 'EPERM'
  }
}

/** Takes the folder's lock for this process; returns how to let it go. */
function lock(dataDir: string): () => void {
  const lockFile = `${resolve(dataDir)}.lock`
  mkdirSync(dirname(lockFile), { recursive: true })
  for (;;) {
    try {
      writeFileSync(lockFile, String(process.pid), { flag: 'wx' })
      break
    } catch (error) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'EEXIST'
      ))
        throw error
      const holder = Number(readFileSync(lockFile, 'utf8'))
      if (
        holder !== process.pid &&
        Number.isInteger(holder) &&
        isRunning(holder)
      )
        throw new DatabaseInUse(dataDir, holder)
      // Left behind by a process that has gone, or by this one: take it over.
      rmSync(lockFile, { force: true })
    }
  }
  const release = (): void => {
    rmSync(lockFile, { force: true })
    process.off('exit', release)
  }
  process.on('exit', release)
  return release
}

const releases = new WeakMap<Database, () => void>()

/** Opens the database at `dataDir` (`memory` for one in memory) and brings its tables up to date. */
export async function openDatabase(dataDir: string): Promise<Database> {
  const release = dataDir === 'memory' ? () => {} : lock(dataDir)
  const client = new PGlite(dataDir === 'memory' ? undefined : dataDir)
  const db = drizzle({ client, schema })
  await migrate(db, { migrationsFolder: 'drizzle' })
  releases.set(db, release)
  return db
}

/** Closes the database and lets another process open its folder. */
export async function closeDatabase(db: Database): Promise<void> {
  await db.$client.close()
  releases.get(db)?.()
}

export { schema }
