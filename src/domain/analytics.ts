// A client's analytics: how the period went, people who reached out week by
// week, and people by Source. The counts by state come from `tabCounts`, the
// same function as the Leads tabs, so the two always agree.

import { tabCounts } from '#/domain/lead'
import type { LeadState, LeadTab } from '#/domain/lead'

/** How many weeks the weekly chart covers, the current week last. */
export const chartWeeks = 26

const dayMs = 24 * 60 * 60 * 1000

/** What the analytics need to know of a Lead of the period: someone who called or texted the client in it. */
export interface LeadFacts {
  state: LeadState
  /** Their first call or text to the client is in the period. */
  isNew: boolean
  /** The Source of their first call or text to the client. */
  source: string
}

/**
 * How the period went, by the Leads tabs' own function: everyone who reached
 * out is All, and each state is its tab.
 */
export interface PeriodSummary {
  counts: Record<LeadTab, number>
  /** Those who reached out for the first time in the period: the Leads marked New. */
  new: number
}

export const periodSummary = (
  leads: ReadonlyArray<LeadFacts>,
): PeriodSummary => ({
  counts: tabCounts(leads),
  new: leads.filter((lead) => lead.isNew).length,
})

/** The start of the week, Monday 00:00 UTC, that a moment falls in. */
export function weekStart(at: Date): Date {
  const day = new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
  )
  const sinceMonday = (day.getUTCDay() + 6) % 7
  return new Date(day.getTime() - sinceMonday * dayMs)
}

/** The start of the first week the chart shows, for a chart drawn at `now`. */
export const chartStart = (now: Date): Date =>
  new Date(weekStart(now).getTime() - (chartWeeks - 1) * 7 * dayMs)

/** Someone reaching out: who, as their number in one form, and when, ISO 8601. */
export interface ReachOut {
  person: string
  occurredAt: string
}

export interface Week {
  /** Monday 00:00 UTC, ISO 8601. */
  start: string
  /** How many people reached out that week, each counted once. */
  people: number
}

/**
 * People who reached out in each of the 26 weeks up to the one `now` falls in,
 * oldest first. Someone who called and texted three times in a week counts
 * once that week; reaching out outside the weeks is not counted.
 */
export function peopleByWeek(
  reachOuts: ReadonlyArray<ReachOut>,
  now: Date,
): Array<Week> {
  const first = chartStart(now).getTime()
  const weeks = Array.from({ length: chartWeeks }, () => new Set<string>())
  for (const { person, occurredAt } of reachOuts) {
    const index = Math.floor(
      (weekStart(new Date(occurredAt)).getTime() - first) / (7 * dayMs),
    )
    weeks[index]?.add(person)
  }
  return weeks.map((people, index) => ({
    start: new Date(first + index * 7 * dayMs).toISOString(),
    people: people.size,
  }))
}

export interface SourceRow {
  source: string
  /** The Leads of the period who first came in on it. */
  people: number
  neverReached: number
}

/** The Leads of the period by the Source they first came in on, most people first, then by name. */
export function bySource(leads: ReadonlyArray<LeadFacts>): Array<SourceRow> {
  const rows = new Map<string, SourceRow>()
  for (const { source, state } of leads) {
    const row = rows.get(source) ?? { source, people: 0, neverReached: 0 }
    row.people += 1
    if (state === 'never-reached') row.neverReached += 1
    rows.set(source, row)
  }
  return [...rows.values()].sort(
    (a, b) => b.people - a.people || a.source.localeCompare(b.source),
  )
}
