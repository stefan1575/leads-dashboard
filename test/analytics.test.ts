import { afterEach, expect, test, vi } from 'vitest'

import { periodStart } from '#/domain/client'
import { addClient, linkCompany } from '#/server/clients/clients'
import { openDatabase, schema } from '#/server/db/database'
import {
  getClientAnalytics,
  getClientLeadsPage,
  listClientLeads,
} from '#/server/functions/leads'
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

async function clientWithMessage(
  occurredAt: Date,
  direction: 'inbound' | 'outbound' = 'inbound',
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
  await db.insert(schema.messages).values({
    id: 'analytics-text',
    kind: 'text',
    companyId: 'analytics',
    trackingNumber: '+15125550100',
    contactNumber: '+15125550142',
    source: 'Website',
    direction,
    occurredAt,
    hasRecording: false,
    deliveryId: delivery.id,
    channel: 'api',
  })
  app.get.mockResolvedValue({ db })
  vi.setSystemTime(now)
  return { db, id: client.id }
}

afterEach(() => {
  vi.useRealTimers()
  app.get.mockReset()
})

test('the counts agree when the cutoff passes during a page load', async () => {
  const { db, id } = await clientWithMessage(periodStart(now))
  let unblock!: () => void
  const delayed = new Promise<void>((resolve) => {
    unblock = resolve
  })
  app.get.mockResolvedValueOnce({ db }).mockImplementationOnce(async () => {
    await delayed
    return { db }
  })
  const list = listClientLeads({ data: { id, tab: 'all', page: 1 } })
  const analytics = getClientAnalytics({ data: { id } })
  try {
    const tabs = await list
    expect(tabs.counts.all).toBe(1)
    vi.setSystemTime(new Date(now.getTime() + 1))
    unblock()
    expect((await analytics).summary.counts).toEqual(tabs.counts)
  } finally {
    unblock()
    await analytics
    await db.$client.close()
  }
}, 30_000)

test('the Leads page reads its tabs and analytics at one moment', async () => {
  const { db, id } = await clientWithMessage(periodStart(now))
  let unblock!: () => void
  const delayed = new Promise<void>((resolve) => {
    unblock = resolve
  })
  app.get.mockImplementationOnce(async () => {
    await delayed
    return { db }
  })
  const page = getClientLeadsPage({ data: { id, tab: 'all', page: 1 } })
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

test('an outbound-only contact did not reach out and is not newly inbound', async () => {
  const { db, id } = await clientWithMessage(now, 'outbound')
  try {
    const { summary } = await getClientAnalytics({ data: { id } })
    expect(summary.counts.all).toBe(1)
    expect({ people: summary.people, new: summary.new }).toEqual({
      people: 0,
      new: 0,
    })
  } finally {
    await db.$client.close()
  }
}, 30_000)

test('the charts are empty when only older activity exists', async () => {
  const { db, id } = await clientWithMessage(new Date('2026-10-01T15:00:00Z'))
  try {
    const { summary, weeks, sources } = await getClientAnalytics({
      data: { id },
    })
    expect(summary.people).toBe(0)
    expect(sources).toEqual([])
    expect(weeks).toHaveLength(26)
    expect(weeks.filter((week) => week.people > 0)).toEqual([])
  } finally {
    await db.$client.close()
  }
}, 30_000)
