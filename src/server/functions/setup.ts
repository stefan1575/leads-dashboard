import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import { clientSetup, saveDetails, saveNumber } from '#/server/setup/setup'
import { signedInStaff } from '#/server/staff/session'
import type { NumberSettings, SetupValue } from '#/domain/setup'
import type {
  ClientSetup,
  HistoryEntry,
  SetupNumber,
  SetupSave,
} from '#/server/setup/setup'

export type { SetupNumber, SetupSave }

/** A line of a client's history as a screen gets it. */
export type HistoryItem = Omit<HistoryEntry, 'at'> & { at: string }

export type SetupPage = Omit<ClientSetup, 'history'> & {
  history: Array<HistoryItem>
}

/** A client's setup: its business details, its numbers and its history; not found when there is no such client. */
export const getSetup = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }): Promise<SetupPage> => {
    const { db } = await getApp()
    const setup = await clientSetup(db, data.id)
    if (setup === null) throw notFound()
    return {
      ...setup,
      history: setup.history.map((entry) => ({
        ...entry,
        at: entry.at.toISOString(),
      })),
    }
  })

const text = z.object({
  field: z.enum(['name', 'trade', 'serviceArea', 'ownerName']),
  from: z.string(),
  to: z.string(),
})

/** One business detail: what it was when the editor started, and what they typed. */
export const saveClientDetail = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.number().int(),
      edit: z.discriminatedUnion('field', [
        text,
        z.object({
          field: z.literal('active'),
          from: z.boolean(),
          to: z.boolean(),
        }),
        z.object({
          field: z.literal('sites'),
          from: z.array(z.string()),
          to: z.string(),
        }),
      ]),
    }),
  )
  .handler(async ({ data }): Promise<SetupSave<SetupValue>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return saveDetails(db, { clientId: data.id, edit: data.edit, by: by.id })
  })

/** One number's where-shown and rings-to: what they were when the editor started, and what they typed. */
export const saveClientNumber = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.number().int(),
      numberId: z.string(),
      from: z.object({
        shownWhere: z.array(z.string()),
        ringsTo: z.string(),
      }),
      shownWhere: z.string(),
      ringsTo: z.string(),
    }),
  )
  .handler(async ({ data }): Promise<SetupSave<NumberSettings>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return saveNumber(db, {
      clientId: data.id,
      numberId: data.numberId,
      from: data.from,
      typed: { shownWhere: data.shownWhere, ringsTo: data.ringsTo },
      by: by.id,
    })
  })
