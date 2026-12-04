import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import {
  channels,
  domainRoles,
  jobsAccesses,
  messageKinds,
} from '#/domain/setup'
import {
  addDomain,
  addRecipient,
  clientSetup,
  globalSetup,
  removeDomain,
  removeRecipient,
  saveDetails,
  saveDomain,
  saveJobs,
  saveNumber,
  saveRecipient,
  setGlobalOn,
  setJobsKey,
  switchRecipient,
} from '#/server/setup/setup'
import { signedInStaff } from '#/server/staff/session'
import type {
  Domain,
  JobsSystem,
  NumberSettings,
  Recipient,
  SetupValue,
} from '#/domain/setup'
import type {
  ClientSetup,
  GlobalRecipient,
  HistoryEntry,
  JobsSetup,
  SavedDomain,
  SavedRecipient,
  SetupNumber,
  SetupSave,
} from '#/server/setup/setup'

export type {
  GlobalRecipient,
  SavedDomain,
  SavedRecipient,
  SetupNumber,
  SetupSave,
}

/** A line of a client's history as a screen gets it. */
export type HistoryItem = Omit<HistoryEntry, 'at'> & { at: string }

/** A client's jobs system as a screen gets it: never its key. */
export type JobsItem = Omit<JobsSetup, 'keySetAt'> & { keySetAt: string | null }

export type SetupPage = Omit<ClientSetup, 'history' | 'jobs'> & {
  jobs: JobsItem
  history: Array<HistoryItem>
}

export interface GlobalPage {
  recipients: Array<SavedRecipient>
  history: Array<HistoryItem>
}

const historyItems = (history: Array<HistoryEntry>): Array<HistoryItem> =>
  history.map((entry) => ({ ...entry, at: entry.at.toISOString() }))

/** A client's setup: its business details, its numbers and its history; not found when there is no such client. */
export const getSetup = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }): Promise<SetupPage> => {
    const { db } = await getApp()
    const setup = await clientSetup(db, data.id)
    if (setup === null) throw notFound()
    return {
      ...setup,
      jobs: {
        ...setup.jobs,
        keySetAt: setup.jobs.keySetAt?.toISOString() ?? null,
      },
      history: historyItems(setup.history),
    }
  })

/** The Global recipients, who get every client's messages, and their History. */
export const getGlobal = createServerFn({ method: 'GET' }).handler(
  async (): Promise<GlobalPage> => {
    const { db } = await getApp()
    const global = await globalSetup(db)
    return { ...global, history: historyItems(global.history) }
  },
)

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

const typedRecipient = z.object({
  name: z.string(),
  channel: z.enum(channels),
  address: z.string(),
  kinds: z.array(z.enum(messageKinds)),
})
const recipient = typedRecipient.extend({ on: z.boolean() })
/** A client's id, or null for the Global list. */
const list = z.number().int().nullable()

export const addClientRecipient = createServerFn({ method: 'POST' })
  .validator(z.object({ id: list, typed: typedRecipient }))
  .handler(async ({ data }): Promise<SetupSave<never>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return addRecipient(db, { clientId: data.id, typed: data.typed, by: by.id })
  })

/** A recipient's parts: what they were when the editor started, and what they typed. */
export const saveClientRecipient = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: list,
      recipientId: z.number().int(),
      from: recipient,
      typed: typedRecipient,
    }),
  )
  .handler(async ({ data }): Promise<SetupSave<Recipient>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return saveRecipient(db, {
      clientId: data.id,
      recipientId: data.recipientId,
      from: data.from,
      typed: data.typed,
      by: by.id,
    })
  })

export const switchClientRecipient = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: list,
      recipientId: z.number().int(),
      from: recipient,
      on: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<SetupSave<Recipient>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return switchRecipient(db, {
      clientId: data.id,
      recipientId: data.recipientId,
      from: data.from,
      on: data.on,
      by: by.id,
    })
  })

export const removeClientRecipient = createServerFn({ method: 'POST' })
  .validator(
    z.object({ id: list, recipientId: z.number().int(), from: recipient }),
  )
  .handler(async ({ data }): Promise<SetupSave<Recipient>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return removeRecipient(db, {
      clientId: data.id,
      recipientId: data.recipientId,
      from: data.from,
      by: by.id,
    })
  })

/** A Global recipient switched on or off for this client only. */
export const setClientGlobalOn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.number().int(),
      recipientId: z.number().int(),
      on: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<SetupSave<never>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return setGlobalOn(db, {
      clientId: data.id,
      recipientId: data.recipientId,
      on: data.on,
      by: by.id,
    })
  })

const domain = z.object({
  name: z.string(),
  role: z.enum(domainRoles),
  owner: z.string(),
  dns: z.string(),
  mail: z.string(),
})

export const addClientDomain = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.number().int(), typed: domain }))
  .handler(async ({ data }): Promise<SetupSave<never>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return addDomain(db, { clientId: data.id, typed: data.typed, by: by.id })
  })

export const saveClientDomain = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.number().int(),
      domainId: z.number().int(),
      from: domain,
      typed: domain,
    }),
  )
  .handler(async ({ data }): Promise<SetupSave<Domain>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return saveDomain(db, {
      clientId: data.id,
      domainId: data.domainId,
      from: data.from,
      typed: data.typed,
      by: by.id,
    })
  })

export const removeClientDomain = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.number().int(),
      domainId: z.number().int(),
      from: domain,
    }),
  )
  .handler(async ({ data }): Promise<SetupSave<Domain>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return removeDomain(db, {
      clientId: data.id,
      domainId: data.domainId,
      from: data.from,
      by: by.id,
    })
  })

const jobs = z.object({
  system: z.string(),
  access: z.union([z.enum(jobsAccesses), z.literal('')]),
})

export const saveClientJobs = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.number().int(), from: jobs, typed: jobs }))
  .handler(async ({ data }): Promise<SetupSave<JobsSystem>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return saveJobs(db, {
      clientId: data.id,
      from: data.from,
      typed: data.typed,
      by: by.id,
    })
  })

/** Sets or replaces the jobs system's key. Nothing sends it back. */
export const setClientJobsKey = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.number().int(), key: z.string() }))
  .handler(async ({ data }): Promise<SetupSave<never>> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    return setJobsKey(db, { clientId: data.id, key: data.key, by: by.id })
  })
