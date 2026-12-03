import { describe, expect, it } from 'vitest'

import {
  bySource,
  chartWeeks,
  peopleByWeek,
  periodSummary,
  weekStart,
} from './analytics'
import { tabCounts } from './lead'
import type { LeadFacts } from './analytics'

// A Thursday.
const now = new Date('2026-12-03T15:00:00.000Z')

const lead = (
  state: LeadFacts['state'],
  source = 'Google Ads',
  newlyReachedOut = true,
  reachedOut = true,
): LeadFacts => ({ state, source, reachedOut, newlyReachedOut })

describe('how the period went', () => {
  it('counts by state exactly as the Leads tabs do', () => {
    const leads = [
      lead('reached'),
      lead('never-reached', 'Website', false),
      lead('needs-follow-up'),
      lead('never-reached'),
    ]
    const summary = periodSummary(leads)
    expect(summary.counts).toEqual(tabCounts(leads))
    expect(summary.people).toBe(4)
    expect(summary.new).toBe(3)
  })

  it('counts as reaching out only those who called or texted the client', () => {
    const summary = periodSummary([
      lead('reached'),
      lead('needs-follow-up', 'Website', false, false),
    ])
    expect(summary.counts.all).toBe(2)
    expect({ people: summary.people, new: summary.new }).toEqual({
      people: 1,
      new: 1,
    })
  })

  it('is all zeros for a client with nobody in the period', () => {
    expect(periodSummary([])).toEqual({
      people: 0,
      new: 0,
      counts: {
        all: 0,
        'never-reached': 0,
        'needs-follow-up': 0,
        reached: 0,
      },
    })
  })
})

describe('people who reached out by week', () => {
  it('a week starts on Monday, UTC', () => {
    expect(weekStart(now).toISOString()).toBe('2026-11-30T00:00:00.000Z')
    expect(weekStart(new Date('2026-11-30T00:00:00.000Z')).toISOString()).toBe(
      '2026-11-30T00:00:00.000Z',
    )
    expect(weekStart(new Date('2026-12-06T23:59:59.000Z')).toISOString()).toBe(
      '2026-11-30T00:00:00.000Z',
    )
  })

  it('covers 26 weeks, the current one last, all empty when nobody reached out', () => {
    const weeks = peopleByWeek([], now)
    expect(weeks).toHaveLength(chartWeeks)
    expect(weeks.at(-1)?.start).toBe('2026-11-30T00:00:00.000Z')
    expect(weeks[0]?.start).toBe('2026-06-08T00:00:00.000Z')
    expect(weeks.every((week) => week.people === 0)).toBe(true)
  })

  it('counts each person once per week, however often they reached out', () => {
    const weeks = peopleByWeek(
      [
        { person: '+15125550001', occurredAt: '2026-12-01T10:00:00.000Z' },
        { person: '+15125550001', occurredAt: '2026-12-02T10:00:00.000Z' },
        { person: '+15125550002', occurredAt: '2026-12-03T10:00:00.000Z' },
        // The week before: the same person again counts there too.
        { person: '+15125550001', occurredAt: '2026-11-29T23:00:00.000Z' },
      ],
      now,
    )
    expect(weeks.at(-1)?.people).toBe(2)
    expect(weeks.at(-2)?.people).toBe(1)
  })

  it('leaves out reaching out before the first week', () => {
    const weeks = peopleByWeek(
      [{ person: '+15125550001', occurredAt: '2026-06-07T23:59:00.000Z' }],
      now,
    )
    expect(weeks.reduce((sum, week) => sum + week.people, 0)).toBe(0)
  })
})

describe('people by Source', () => {
  it('lists each Source with its people and how many were never reached', () => {
    expect(
      bySource([
        lead('never-reached', 'Website'),
        lead('reached', 'Google Ads'),
        lead('never-reached', 'Google Ads'),
        lead('needs-follow-up', 'Google Ads'),
        lead('reached', 'Website'),
        lead('reached', 'Yelp'),
      ]),
    ).toEqual([
      { source: 'Google Ads', people: 3, neverReached: 1 },
      { source: 'Website', people: 2, neverReached: 1 },
      { source: 'Yelp', people: 1, neverReached: 0 },
    ])
  })

  it('is empty for a client with nobody in the period', () => {
    expect(bySource([])).toEqual([])
  })
})
