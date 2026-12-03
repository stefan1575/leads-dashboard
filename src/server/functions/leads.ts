import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import { conversationOf, leadsAndReachOutsOf } from '#/server/leads/leads'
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
import type { LeadRow, LeadsAndReachOuts } from '#/server/leads/leads'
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

/** One page of a tab of Leads, and how many each tab lists. */
function leadsPage(
  all: ReadonlyArray<LeadRow>,
  shown: LeadTab,
  page: number,
): Leads {
  const listed =
    shown === 'all' ? all : all.filter((lead) => lead.state === shown)
  const from = (page - 1) * pageSize
  return {
    tab: shown,
    counts: tabCounts(all),
    total: listed.length,
    page,
    pageSize,
    leads: listed.slice(from, from + pageSize),
  }
}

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
 * A client's analytics, from its Leads of the period at `now`: the people who
 * called or texted it in the period. With nobody in the period, the weekly
 * chart is empty too, though people reached out before.
 */
const analyticsOf = (
  { leads, reachOuts }: LeadsAndReachOuts,
  now: Date,
): Analytics => ({
  summary: periodSummary(leads),
  weeks: peopleByWeek(leads.length === 0 ? [] : reachOuts, now),
  sources: bySource(leads),
})

/** A client's Leads page: one tab's page of Leads and the analytics above it. */
export interface LeadsPage {
  list: Leads
  analytics: Analytics
}

/**
 * A client's Leads page, the tabs and the analytics from one read of its Leads
 * at one moment, so their counts are the same.
 */
export const getClientLeadsPage = createServerFn({ method: 'GET' })
  .validator(
    z.object({ id: z.number().int(), tab, page: z.number().int().min(1) }),
  )
  .handler(async ({ data }): Promise<LeadsPage> => {
    const now = new Date()
    const { db } = await getApp()
    const read = await leadsAndReachOutsOf(
      db,
      data.id,
      periodStart(now),
      chartStart(now),
    )
    return {
      list: leadsPage(read.leads, data.tab, data.page),
      analytics: analyticsOf(read, now),
    }
  })
