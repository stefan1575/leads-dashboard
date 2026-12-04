// A client's history is kept as it was written: the database itself refuses
// to change, delete or empty it. This is the one file besides writeSetup that
// lint lets write the setup tables, to show the database refuses.

import { expect, test } from 'vitest'

import { addClient } from '#/server/clients/clients'
import { openDatabase, schema } from '#/server/db/database'

test('the database refuses to change, delete or empty a client history', async () => {
  const db = await openDatabase('memory')
  const added = await addClient(db, { name: 'Acme Roofing', addedBy: null })
  expect(added.done).toBe(true)
  await expect(
    db.update(schema.setupHistory).set({ after: 'rewritten' }),
  ).rejects.toThrow()
  await expect(db.delete(schema.setupHistory)).rejects.toThrow()
  await expect(db.$client.exec('TRUNCATE setup_history')).rejects.toThrow()
  expect(await db.select().from(schema.setupHistory)).toMatchObject([
    { field: 'added', after: 'Acme Roofing' },
  ])
}, 30_000)
