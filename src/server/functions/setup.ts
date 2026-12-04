import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import { clientSetup, saveDetails, saveNumber } from '#/server/setup/setup'
import { signedInStaff } from '#/server/staff/session'
import type { Change } from '#/server/clients/clients'
import type {
  ClientSetup,
  HistoryEntry,
  SetupNumber,
} from '#/server/setup/setup'

export type { Change, SetupNumber }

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

export const saveClientDetails = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.number().int(),
      /** Only the details the editor changed. */
      details: z
        .object({
          name: z.string(),
          active: z.boolean(),
          trade: z.string(),
          serviceArea: z.string(),
          sites: z.string(),
          ownerName: z.string(),
        })
        .partial(),
    }),
  )
  .handler(async ({ data }): Promise<Change> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return saveDetails(db, {
      clientId: data.id,
      // Drop the keys zod leaves as undefined, so each key means a change.
      typed: Object.fromEntries(
        Object.entries(data.details).filter(([, value]) => value !== undefined),
      ),
      by: by.id,
    })
  })

export const saveClientNumber = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.number().int(),
      numberId: z.string(),
      shownWhere: z.string(),
      ringsTo: z.string(),
    }),
  )
  .handler(async ({ data }): Promise<Change> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return saveNumber(db, {
      clientId: data.id,
      numberId: data.numberId,
      typed: { shownWhere: data.shownWhere, ringsTo: data.ringsTo },
      by: by.id,
    })
  })
