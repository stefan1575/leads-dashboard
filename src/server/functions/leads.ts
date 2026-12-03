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
import type { Database } from '#/server/db/database'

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

/** One page of a client's Leads of the period its pages show, in one tab. */
export const listClientLeads = createServerFn({ method: 'GET' })
  .validator(
    z.object({ id: z.number().int(), tab, page: z.number().int().min(1) }),
  )
  .handler(async ({ data }): Promise<Leads> => {
    const now = new Date()
    const { db } = await getApp()
    return leadsPage(
      await leadsOf(db, data.id, periodStart(now)),
      data.tab,
      data.page,
    )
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
 * A client's analytics, from its Leads of the period at `now`. With nobody in
 * the period, the weekly chart is empty too, though people reached out before.
 */
async function analyticsOf(
  db: Database,
  clientId: number,
  leads: ReadonlyArray<LeadRow>,
  now: Date,
): Promise<Analytics> {
  return {
    summary: periodSummary(leads),
    weeks: peopleByWeek(
      leads.length === 0
        ? []
        : await reachOutsOf(db, clientId, chartStart(now)),
      now,
    ),
    sources: bySource(leads),
  }
}

/** A client's analytics, its counts by state worked out by the Leads tabs' function. */
export const getClientAnalytics = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }): Promise<Analytics> => {
    const now = new Date()
    const { db } = await getApp()
    return analyticsOf(
      db,
      data.id,
      await leadsOf(db, data.id, periodStart(now)),
      now,
    )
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
    const all = await leadsOf(db, data.id, periodStart(now))
    return {
      list: leadsPage(all, data.tab, data.page),
      analytics: await analyticsOf(db, data.id, all, now),
    }
  })
