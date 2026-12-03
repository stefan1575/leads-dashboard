import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import {
  addClient,
  findClient,
  linkCompany,
  listClients,
  listCompanies,
  messagesOf,
  renameClient,
  setClientActive,
  switcherClients,
  unlinkCompany,
} from '#/server/clients/clients'
import { signedInStaff } from '#/server/staff/session'
import type { SwitcherClient } from '#/domain/client'
import type {
  Change,
  ClientSummary,
  CompanyRow,
  MessageRow,
} from '#/server/clients/clients'

export type { Change, ClientSummary, CompanyRow, SwitcherClient }

/** A Message as a screen gets it. */
export type MessageItem = Omit<MessageRow, 'occurredAt'> & {
  occurredAt: string
}

const shown = 200

const toItem = (message: MessageRow): MessageItem => ({
  ...message,
  occurredAt: message.occurredAt.toISOString(),
})

/** The clients the header's switcher lists. */
export const listSwitcherClients = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Array<SwitcherClient>> => {
    const { db } = await getApp()
    return switcherClients(db)
  },
)

/** Every client, by name. */
export const listAllClients = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Array<ClientSummary>> => {
    const { db } = await getApp()
    return listClients(db)
  },
)

export const addNewClient = createServerFn({ method: 'POST' })
  .validator(z.object({ name: z.string() }))
  .handler(async ({ data }): Promise<Change> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    const added = await addClient(db, { name: data.name, addedBy: by.id })
    return added.done ? { done: true } : added
  })

export const renameAClient = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.number().int(), name: z.string() }))
  .handler(async ({ data }): Promise<Change> => {
    const { db } = await getApp()
    return renameClient(db, data.id, data.name)
  })

export const setAClientActive = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.number().int(), active: z.boolean() }))
  .handler(async ({ data }): Promise<void> => {
    const { db } = await getApp()
    await setClientActive(db, data.id, data.active)
  })

/** The call tracker's companies, each with its client. */
export const listCallTrackerCompanies = createServerFn({
  method: 'GET',
}).handler(async (): Promise<Array<CompanyRow>> => {
  const { db } = await getApp()
  return listCompanies(db)
})

/** Links a company to a client, or unlinks it when `clientId` is null. */
export const setCompanyClient = createServerFn({ method: 'POST' })
  .validator(
    z.object({ companyId: z.string(), clientId: z.number().int().nullable() }),
  )
  .handler(async ({ data }): Promise<void> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    if (data.clientId === null) await unlinkCompany(db, data.companyId)
    else
      await linkCompany(db, {
        companyId: data.companyId,
        clientId: data.clientId,
        linkedBy: by.id,
      })
  })

/** One client, for its pages; not found when there is no such client. */
export const getClient = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }): Promise<ClientSummary> => {
    const { db } = await getApp()
    const client = await findClient(db, data.id)
    if (client === null) throw notFound()
    return client
  })

export interface Messages {
  total: number
  messages: Array<MessageItem>
}

/** A client's newest calls and texts. */
export const listClientMessages = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }): Promise<Messages> => {
    const { db } = await getApp()
    const { total, messages } = await messagesOf(
      db,
      { clientId: data.id },
      shown,
    )
    return { total, messages: messages.map(toItem) }
  })

/** The newest calls and texts whose company is linked to no client, and those companies. */
export const listUnassigned = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Messages & { companies: Array<CompanyRow> }> => {
    const { db } = await getApp()
    const { total, messages } = await messagesOf(db, 'unassigned', shown)
    const companies = (await listCompanies(db)).filter(
      (company) => company.client === null && company.calls + company.texts > 0,
    )
    return { total, messages: messages.map(toItem), companies }
  },
)
