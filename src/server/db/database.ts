// The app's database: Postgres run in-process by PGlite. Its files live in the
// folder DATA_DIR names (default `.data/`); DATA_DIR=memory keeps it in memory.

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'

import * as schema from './schema'

export type Database = ReturnType<typeof drizzle<typeof schema>>

/** Opens the database at `dataDir` (`memory` for one in memory) and brings its tables up to date. */
export async function openDatabase(dataDir: string): Promise<Database> {
  const client = new PGlite(dataDir === 'memory' ? undefined : dataDir)
  const db = drizzle({ client, schema })
  await migrate(db, { migrationsFolder: 'drizzle' })
  return db
}

export { schema }
