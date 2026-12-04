// The one function that writes a client's setup: `clients`, `number_setup`
// and `setup_history`. Each change and its history are written together, in
// one transaction, with who made it, when, and the value before and after;
// a write that changes nothing writes no history. Lint fails any other code
// that writes those tables (see `setup-writes` in eslint.config.js).

import { and, eq } from 'drizzle-orm'

import { changedFields, detailFields, numberFields } from '#/domain/setup'
import { schema } from '#/server/db/database'
import type {
  BusinessDetails,
  NumberSettings,
  SetupValue,
} from '#/domain/setup'
import type { Database } from '#/server/db/database'

export type SetupWrite =
  /** A new client, active, with nothing but its name. */
  | { kind: 'add'; name: string }
  /** Some of a client's business details. */
  | { kind: 'details'; clientId: number; details: Partial<BusinessDetails> }
  /** What is typed about one of a client's tracking numbers. */
  | {
      kind: 'number'
      clientId: number
      /** The call tracker's id for the number, and the number itself. */
      numberId: string
      number: string
      settings: NumberSettings
    }

/** What was written: the client's id and how many parts changed; null when there is no such client. */
export type Written = { clientId: number; changed: number } | null

type HistoryRow = typeof schema.setupHistory.$inferInsert

export async function writeSetup(
  db: Database,
  { by, write }: { by: number | null; write: SetupWrite },
): Promise<Written> {
  const at = new Date()
  return db.transaction(async (tx): Promise<Written> => {
    const record = async (
      rows: ReadonlyArray<Omit<HistoryRow, 'at' | 'by'>>,
    ): Promise<void> => {
      if (rows.length > 0)
        await tx
          .insert(schema.setupHistory)
          .values(rows.map((row) => ({ ...row, at, by })))
    }

    switch (write.kind) {
      case 'add': {
        const [added] = await tx
          .insert(schema.clients)
          .values({ name: write.name, addedBy: by, addedAt: at })
          .returning({ id: schema.clients.id })
        if (added === undefined) throw new Error('the client was not added')
        await record([
          {
            clientId: added.id,
            field: 'added',
            before: null,
            after: write.name,
          },
        ])
        return { clientId: added.id, changed: 1 }
      }

      case 'details': {
        const [current] = await tx
          .select()
          .from(schema.clients)
          .where(eq(schema.clients.id, write.clientId))
          .for('update')
        if (current === undefined) return null
        const after: BusinessDetails = { ...current, ...write.details }
        const changes = changedFields(detailFields, current, after)
        if (changes.length === 0)
          return { clientId: write.clientId, changed: 0 }
        await tx
          .update(schema.clients)
          .set(
            Object.fromEntries(
              changes.map(({ field }) => [field, after[field]]),
            ) satisfies Partial<Record<keyof BusinessDetails, SetupValue>>,
          )
          .where(eq(schema.clients.id, write.clientId))
        await record(
          changes.map((change) => ({ clientId: write.clientId, ...change })),
        )
        return { clientId: write.clientId, changed: changes.length }
      }

      case 'number': {
        const [client] = await tx
          .select({ id: schema.clients.id })
          .from(schema.clients)
          .where(eq(schema.clients.id, write.clientId))
          .for('update')
        if (client === undefined) return null
        const key = and(
          eq(schema.numberSetup.clientId, write.clientId),
          eq(schema.numberSetup.numberId, write.numberId),
        )
        const [current] = await tx.select().from(schema.numberSetup).where(key)
        const before: NumberSettings = current ?? {
          shownWhere: [],
          ringsTo: '',
        }
        const changes = changedFields(numberFields, before, write.settings)
        if (changes.length === 0)
          return { clientId: write.clientId, changed: 0 }
        await tx
          .insert(schema.numberSetup)
          .values({
            clientId: write.clientId,
            numberId: write.numberId,
            ...write.settings,
          })
          .onConflictDoUpdate({
            target: [schema.numberSetup.clientId, schema.numberSetup.numberId],
            set: write.settings,
          })
        await record(
          changes.map((change) => ({
            clientId: write.clientId,
            numberId: write.numberId,
            number: write.number,
            ...change,
          })),
        )
        return { clientId: write.clientId, changed: changes.length }
      }
    }
  })
}
