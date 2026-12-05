import { expect, test } from 'vitest'
import { periodLeads } from '../../src/domain/lead.ts'
import type { LeadTouch } from '../../src/domain/lead.ts'

const since = new Date('2026-10-31T12:00:00Z')
const until = new Date('2026-11-30T12:00:00Z')

function caller(id: string, number: string, dates: string[]) {
  return {
    lead: { id, number },
    touches: dates.map((at): LeadTouch => ({
      kind: 'call',
      status: 'missed',
      direction: 'inbound',
      at,
      source: 'Radio',
      customerName: null,
    })),
  }
}

const historical = caller('historical', '+12025550101', [
  '2026-10-15T12:00:00Z',
  '2026-10-16T12:00:00Z',
])
const recent = caller('recent', '+12025550102', ['2026-11-29T12:00:00Z'])

test('the 26-week chart counts people who reached out that week even if they did not call again in the last 30 days', () => {
  const analytics = periodLeads([historical, recent], since, until)
  expect(analytics.rows.map((row) => row.id)).toEqual(['recent'])
  expect(analytics.counts.all).toBe(1)
  expect(analytics.weeks.at(-1)?.people).toBe(1)
  expect(
    analytics.weeks.find((week) => week.end === '2026-10-19T12:00:00.000Z')
      ?.people,
  ).toBe(1)
})

test('historical calls alone leave the chart empty when nobody reached out in the last 30 days', () => {
  const analytics = periodLeads([historical], since, until)
  expect(analytics.counts.all).toBe(0)
  expect(analytics.weeks.every((week) => week.people === 0)).toBe(true)
})
