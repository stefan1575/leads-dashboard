import { describe, expect, test } from 'vitest'

import { byAttention, dashboardCounts } from '#/domain/dashboard'
import type { DashboardRow } from '#/domain/dashboard'

const row = (made: Partial<DashboardRow> & { name: string }): DashboardRow => ({
  id: 0,
  companies: 1,
  reachedOut: 0,
  neverReached: 0,
  needsFollowUp: 0,
  latestInAt: null,
  ...made,
})

describe("a client's counts on the Dashboard", () => {
  test('are its Leads tabs: everyone who reached out, and those in each state', () => {
    expect(
      dashboardCounts([
        { state: 'never-reached' },
        { state: 'needs-follow-up' },
        { state: 'needs-follow-up' },
        { state: 'reached' },
      ]),
    ).toEqual({ reachedOut: 4, neverReached: 1, needsFollowUp: 2 })
  })

  test('are zeros with nobody in the period', () => {
    expect(dashboardCounts([])).toEqual({
      reachedOut: 0,
      neverReached: 0,
      needsFollowUp: 0,
    })
  })
})

describe('the Dashboard by who needs attention most', () => {
  test('the most people waiting come first, never reached or needing follow-up alike', () => {
    const names = byAttention([
      row({ name: 'Calm', neverReached: 1 }),
      row({ name: 'Busy', neverReached: 2, needsFollowUp: 3 }),
      row({ name: 'Middling', needsFollowUp: 4 }),
    ]).map((r) => r.name)
    expect(names).toEqual(['Busy', 'Middling', 'Calm'])
  })

  test('with as many waiting, the most never reached first', () => {
    const names = byAttention([
      row({ name: 'Follow-ups', needsFollowUp: 3 }),
      row({ name: 'Unreached', neverReached: 2, needsFollowUp: 1 }),
    ]).map((r) => r.name)
    expect(names).toEqual(['Unreached', 'Follow-ups'])
  })

  test('then the latest to hear from someone, then by name, and a client nobody has called last', () => {
    const names = byAttention([
      row({ name: 'Silent', companies: 0 }),
      row({ name: 'Older', latestInAt: '2026-03-01T00:00:00.000Z' }),
      row({ name: 'Newer', latestInAt: '2026-03-02T00:00:00.000Z' }),
      row({ name: 'Also silent' }),
    ]).map((r) => r.name)
    expect(names).toEqual(['Newer', 'Older', 'Also silent', 'Silent'])
  })
})
