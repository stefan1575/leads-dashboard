import { systemClock } from '../../lib/clock.ts'
import { createServerFn } from '@tanstack/react-start'
import { staffOnly } from '../guard.ts'
import { clientLeads, leadConversation } from '../leads.ts'
import type { LeadConversation, Leads } from '../leads.ts'
import { stringField } from './input.ts'

export type { LeadConversation, Leads }

/** A client's Leads of the last 30 days, each in its one state, with the count of each. */
export const listClientLeads = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ clientId: stringField(data, 'clientId') }))
  .handler(({ context, data }): Promise<Leads> =>
    clientLeads(context.db, data.clientId, systemClock.now()),
  )

/** One of a client's Leads with every call and text, both ways, in time order. */
export const readLeadConversation = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    clientId: stringField(data, 'clientId'),
    leadId: stringField(data, 'leadId'),
  }))
  .handler(({ context, data }): Promise<LeadConversation | null> =>
    leadConversation(context.db, data.clientId, data.leadId),
  )
