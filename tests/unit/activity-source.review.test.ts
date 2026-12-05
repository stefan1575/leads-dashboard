import { expect, test } from 'vitest'
import { clientActivity } from '../../src/server/activity.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { findConnection, take } from '../../src/server/intake/deliveries.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'

test('every listed tracking number supplies its Source to Activity', async () => {
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, agency.id, 'Example Plumbing')
  const companyId = 'example-company'
  await linkCompany(
    staff.db,
    agency.id,
    {
      connectionId: agency.connectionId,
      companyId,
    },
    client.id,
  )
  const connection = await findConnection(agency.admin, agency.connectionId)
  if (!connection) throw new Error('No connection')
  const now = new Date('2026-11-30T12:00:00Z')
  const numbers = Array.from({ length: 1001 }, (_, i) => ({
    id: 'number-' + String(i),
    companyId,
    number: '+1202555' + String(i).padStart(4, '0'),
    source: 'Source ' + String(i),
  }))
  const texts = numbers.map(({ id, number }) => ({
    id,
    companyId,
    trackingNumber: number,
    customerNumber: '+12025550199',
    customerName: 'Morgan Example',
    direction: 'inbound',
    body: 'Example inquiry',
    sentAt: now.toISOString(),
  }))

  for (const [kind, payload] of [
    ['numbers', numbers],
    ['texts', texts],
  ] as const) {
    await take(agency.admin, {
      connection,
      receivedAt: now,
      channel: 'api',
      kind,
      about: null,
      request: '/v1/' + kind,
      status: 200,
      contentType: 'application/json',
      signature: null,
      body: new TextEncoder().encode(JSON.stringify({ [kind]: payload })),
      refusedBecause: null,
    })
  }

  const items = (await clientActivity(staff.db, client.id, now)).days.flatMap(
    (day) => day.items,
  )
  expect(items).toHaveLength(numbers.length)
  const expected = new Map(
    numbers.map((number) => [number.number, number.source]),
  )
  expect(
    items
      .filter((item) => item.source !== expected.get(item.trackingNumber))
      .map((item) => ({ number: item.trackingNumber, source: item.source })),
  ).toEqual([])
})
