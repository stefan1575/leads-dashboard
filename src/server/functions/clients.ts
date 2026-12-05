import { createServerFn } from '@tanstack/react-start'
import { systemClock } from '../../lib/clock.ts'
import type { ClientSummary } from '../../domain/client.ts'
import {
  ClientRefused,
  addClient,
  clientMessages,
  linkCompany,
  listClients,
  listCompanies,
  renameClient,
  setClientActive,
  unassignedMessages,
} from '../clients.ts'
import type { CompanySummary, MessagePage } from '../clients.ts'
import { staffOnly } from '../guard.ts'
import {
  booleanField,
  numberField,
  stringField,
  stringOrNullField,
} from './input.ts'

export type { CompanySummary, MessagePage }

/** What a change to a client came to: done, or refused with why. */
export type Changed = { done: true } | { done: false; refusedBecause: string }

async function change(make: () => Promise<unknown>): Promise<Changed> {
  try {
    await make()
    return { done: true }
  } catch (error) {
    if (error instanceof ClientRefused)
      return { done: false, refusedBecause: error.message }
    throw error
  }
}

/** Every client of the signed-in staff member's agency, by name. */
export const listAgencyClients = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(({ context }): Promise<ClientSummary[]> => listClients(context.db))

export const addAgencyClient = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ name: stringField(data, 'name') }))
  .handler(({ context, data }): Promise<Changed> =>
    change(() => addClient(context.db, systemClock.now(), data.name)),
  )

export const renameAgencyClient = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    clientId: stringField(data, 'clientId'),
    name: stringField(data, 'name'),
  }))
  .handler(({ context, data }): Promise<Changed> =>
    change(() =>
      renameClient(context.db, data.clientId, data.name, systemClock.now()),
    ),
  )

/** Marks a client inactive, or active again. */
export const setAgencyClientActive = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    clientId: stringField(data, 'clientId'),
    active: booleanField(data, 'active'),
  }))
  .handler(({ context, data }): Promise<Changed> =>
    change(() =>
      setClientActive(
        context.db,
        data.clientId,
        data.active,
        systemClock.now(),
      ),
    ),
  )

/** Every company the agency's call trackers know, with its client. */
export const listAgencyCompanies = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(({ context }): Promise<CompanySummary[]> =>
    listCompanies(context.db),
  )

/** Links a company to a client, or unlinks it when the client is null. */
export const linkAgencyCompany = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    connectionId: stringField(data, 'connectionId'),
    companyId: stringField(data, 'companyId'),
    clientId: stringOrNullField(data, 'clientId'),
  }))
  .handler(({ context, data }): Promise<Changed> =>
    change(() =>
      linkCompany(
        context.db,
        context.agencyId,
        { connectionId: data.connectionId, companyId: data.companyId },
        data.clientId,
      ),
    ),
  )

/** One page of the calls and texts whose company has no client, newest first. */
export const listUnassigned = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ page: numberField(data, 'page') }))
  .handler(({ context, data }): Promise<MessagePage> =>
    unassignedMessages(context.db, data.page),
  )

/** One page of a client's calls and texts, newest first. */
export const listClientMessages = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    clientId: stringField(data, 'clientId'),
    page: numberField(data, 'page'),
  }))
  .handler(({ context, data }): Promise<MessagePage> =>
    clientMessages(context.db, data.clientId, data.page),
  )
