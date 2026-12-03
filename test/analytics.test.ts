// A client's Leads page: its tabs and its analytics, from one read at one moment.

import { afterEach, expect, test, vi } from 'vitest'

import { periodStart } from '#/domain/client'
import { addClient, linkCompany } from '#/server/clients/clients'
import { openDatabase, schema } from '#/server/db/database'
import { getClientLeadsPage } from '#/server/functions/leads'
import { keep } from '#/server/intake/deliveries'
import type { Database } from '#/server/db/database'

const app = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('#/server/app', () => ({ getApp: app.get }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    validator: () => ({
      handler: (handler: unknown) => handler,
    }),
  }),
}))

const now = new Date('2026-12-03T15:00:00Z')
const daysAgo = (days: number): Date =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

interface Made {
  person: string
  at: Date
  direction?: 'inbound' | 'outbound'
  kind?: 'call' | 'text'
  status?: 'answered' | 'missed'
  source?: string
}

/** A client of its own with these calls and texts, and the clock at `now`. */
async function clientWith(
  made: ReadonlyArray<Made>,
): Promise<{ db: Database; id: number }> {
  const db = await openDatabase('memory')
  const client = await addClient(db, {
    name: 'Northwind Roofing',
    addedBy: null,
  })
  if (!client.done) throw new Error(client.problem)
  await linkCompany(db, {
    clientId: client.id,
    companyId: 'analytics',
    linkedBy: null,
  })
  const delivery = await keep(db, {
    channel: 'api',
    request: 'GET /v1/texts',
    httpStatus: 200,
    signature: null,
    body: '{}',
    contentType: 'application/json',
    accepted: true,
    refusal: null,
  })
  if (made.length > 0)
    await db.insert(schema.messages).values(
      made.map((m, index) => {
        const kind = m.kind ?? 'text'
        return {
          id: `analytics-${String(index)}`,
          kind,
          status: kind === 'call' ? (m.status ?? 'missed') : null,
          companyId: 'analytics',
          trackingNumber: '+15125550100',
          contactNumber: m.person,
          source: m.source ?? 'Website',
          direction: m.direction ?? 'inbound',
          occurredAt: m.at,
          hasRecording: false,
          deliveryId: delivery.id,
          channel: 'api' as const,
        }
      }),
    )
  app.get.mockResolvedValue({ db })
  vi.setSystemTime(now)
  return { db, id: client.id }
}

const pageOf = (id: number) =>
  getClientLeadsPage({ data: { id, tab: 'all', page: 1 } })

afterEach(() => {
  vi.useRealTimers()
  app.get.mockReset()
})

test('the Leads page reads its tabs and analytics at one moment', async () => {
  const { db, id } = await clientWith([
    { person: '+15125550142', at: periodStart(now) },
  ])
  let unblock!: () => void
  const delayed = new Promise<void>((resolve) => {
    unblock = resolve
  })
  app.get.mockImplementationOnce(async () => {
    await delayed
    return { db }
  })
  const page = pageOf(id)
  try {
    vi.setSystemTime(new Date(now.getTime() + 1))
    unblock()
    const { list, analytics } = await page
    expect(list.counts.all).toBe(1)
    expect(analytics.summary.counts).toEqual(list.counts)
  } finally {
    unblock()
    await page
    await db.$client.close()
  }
}, 30_000)

test('the numbers are the tabs, the new are the Leads marked New, and the Sources add up', async () => {
  const { db, id } = await clientWith([
    // New, never reached, on Google Ads.
    {
      person: '+15125550001',
      at: daysAgo(2),
      kind: 'call',
      source: 'Google Ads',
    },
    // Reached out before the period too: not new. Reached by a text back.
    { person: '+15125550002', at: daysAgo(45), source: 'Yelp' },
    { person: '+15125550002', at: daysAgo(5), source: 'Website' },
    { person: '+15125550002', at: daysAgo(4), direction: 'outbound' },
    // The client called first, before the period; their first call in is new.
    {
      person: '+15125550003',
      at: daysAgo(40),
      kind: 'call',
      direction: 'outbound',
      status: 'answered',
      source: 'Main Line',
    },
    {
      person: '+15125550003',
      at: daysAgo(3),
      kind: 'call',
      source: 'Google Ads',
    },
    // Only called by the client in the period: not one of them.
    {
      person: '+15125550004',
      at: daysAgo(1),
      kind: 'call',
      direction: 'outbound',
      status: 'answered',
    },
  ])
  try {
    const { list, analytics } = await pageOf(id)
    expect(list.counts).toEqual({
      all: 3,
      'never-reached': 1,
      'needs-follow-up': 1,
      reached: 1,
    })
    expect(analytics.summary.counts).toEqual(list.counts)
    expect(analytics.summary.new).toBe(
      list.leads.filter((lead) => lead.isNew).length,
    )
    expect(analytics.summary.new).toBe(2)
    expect(analytics.sources).toEqual([
      { source: 'Google Ads', people: 2, neverReached: 1 },
      { source: 'Yelp', people: 1, neverReached: 0 },
    ])
    // Each person once a week: two of them reached out this week and last.
    expect(analytics.weeks).toHaveLength(26)
    expect(analytics.weeks.reduce((sum, w) => sum + w.people, 0)).toBe(4)
  } finally {
    await db.$client.close()
  }
}, 30_000)

test('someone the client only texted in the period is in neither the tabs nor the cards', async () => {
  const { db, id } = await clientWith([
    { person: '+15125550142', at: now, direction: 'outbound' },
  ])
  try {
    const { list, analytics } = await pageOf(id)
    expect(list.counts.all).toBe(0)
    expect(analytics.summary).toEqual({ counts: list.counts, new: 0 })
    expect(analytics.sources).toEqual([])
  } finally {
    await db.$client.close()
  }
}, 30_000)

test('someone who last reached out before the period, then answered the client in it, is in neither the tabs nor the cards', async () => {
  const { db, id } = await clientWith([
    { person: '+15125550142', at: daysAgo(40), kind: 'call' },
    {
      person: '+15125550142',
      at: daysAgo(10),
      kind: 'call',
      direction: 'outbound',
      status: 'answered',
    },
  ])
  try {
    const { list, analytics } = await pageOf(id)
    expect(list.counts.all).toBe(0)
    expect(analytics.summary.counts).toEqual(list.counts)
    expect(analytics.weeks.filter((week) => week.people > 0)).toEqual([])
  } finally {
    await db.$client.close()
  }
}, 30_000)

test('the charts are empty when only older activity exists', async () => {
  const { db, id } = await clientWith([
    { person: '+15125550142', at: new Date('2026-10-01T15:00:00Z') },
  ])
  try {
    const { analytics } = await pageOf(id)
    expect(analytics.summary.counts.all).toBe(0)
    expect(analytics.summary.new).toBe(0)
    expect(analytics.sources).toEqual([])
    expect(analytics.weeks).toHaveLength(26)
    expect(analytics.weeks.filter((week) => week.people > 0)).toEqual([])
  } finally {
    await db.$client.close()
  }
}, 30_000)
