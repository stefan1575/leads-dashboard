import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import { conversationOf, leadsOf, reachOutsOf } from '#/server/leads/leads'
import {
  bySource,
  chartStart,
  peopleByWeek,
  periodSummary,
} from '#/domain/analytics'
import { pageSize, periodStart } from '#/domain/client'
import { leadTabs, tabCounts } from '#/domain/lead'
import type { PeriodSummary, SourceRow, Week } from '#/domain/analytics'
import type { LeadTab } from '#/domain/lead'
import type { LeadRow } from '#/server/leads/leads'
import type { MessageItem } from '#/server/functions/clients'

export type { LeadRow }

/** One page of a client's Leads in one tab, and how many each tab lists. */
export interface Leads {
  tab: LeadTab
  counts: Record<LeadTab, number>
  /** How many Leads the tab lists in all. */
  total: number
  page: number
  pageSize: number
  leads: Array<LeadRow>
}

const tab = z.enum(leadTabs)

/** One page of a client's Leads of the period its pages show, in one tab. */
export const listClientLeads = createServerFn({ method: 'GET' })
  .validator(
    z.object({ id: z.number().int(), tab, page: z.number().int().min(1) }),
  )
  .handler(async ({ data }): Promise<Leads> => {
    const { db } = await getApp()
    const all = await leadsOf(db, data.id, periodStart(new Date()))
    const listed =
      data.tab === 'all' ? all : all.filter((lead) => lead.state === data.tab)
    const from = (data.page - 1) * pageSize
    return {
      tab: data.tab,
      counts: tabCounts(all),
      total: listed.length,
      page: data.page,
      pageSize,
      leads: listed.slice(from, from + pageSize),
    }
  })

/** One Lead of a client's, and their calls and texts with it, oldest first. */
export interface Conversation {
  lead: LeadRow
  messages: Array<MessageItem>
}

/** One Lead's conversation; not found when the client has no such Lead. */
export const getLeadConversation = createServerFn({ method: 'GET' })
  .validator(z.object({ clientId: z.number().int(), leadId: z.number().int() }))
  .handler(async ({ data }): Promise<Conversation> => {
    const { db } = await getApp()
    const found = await conversationOf(
      db,
      data.clientId,
      data.leadId,
      periodStart(new Date()),
    )
    if (found === null) throw notFound()
    return {
      lead: found.lead,
      messages: found.messages.map((message) => ({
        ...message,
        occurredAt: message.occurredAt.toISOString(),
      })),
    }
  })

/** A client's analytics: how the period went, people who reached out by week, and people by Source. */
export interface Analytics {
  summary: PeriodSummary
  weeks: Array<Week>
  sources: Array<SourceRow>
}

/**
 * A client's analytics. The counts by state are worked out from the same Leads
 * by the same function as the Leads tabs, so they are always the tabs' counts.
 */
export const getClientAnalytics = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }): Promise<Analytics> => {
    const { db } = await getApp()
    const now = new Date()
    const leads = await leadsOf(db, data.id, periodStart(now))
    return {
      summary: periodSummary(leads),
      weeks: peopleByWeek(await reachOutsOf(db, data.id, chartStart(now)), now),
      sources: bySource(leads),
    }
  })
