import { expect, test } from 'vitest'
import { contents } from '../../src/domain/delivery.ts'
import type { DeliverySummary } from '../../src/domain/delivery.ts'
import { replacesHeldVersion } from '../../src/domain/message.ts'

test("the API's version of a Message replaces any held, and a webhook's never does", () => {
  expect(replacesHeldVersion('api')).toBe(true)
  expect(replacesHeldVersion('webhook')).toBe(false)
})

test('a delivery says what it holds', () => {
  const delivery: DeliverySummary = {
    id: 1,
    receivedAt: '2026-11-30T12:00:00.000Z',
    channel: 'api',
    kind: 'calls',
    about: null,
    request: 'http://127.0.0.1/v1/calls',
    status: 200,
    accepted: true,
    refusedBecause: null,
    itemCount: 12,
  }
  expect(contents(delivery)).toBe('12 calls')
  expect(contents({ ...delivery, kind: 'texts', itemCount: 1 })).toBe('1 text')
  expect(
    contents({
      ...delivery,
      kind: 'recording',
      about: 'ca_3',
      itemCount: null,
    }),
  ).toBe('Recording of ca_3')
  expect(
    contents({
      ...delivery,
      channel: 'webhook',
      kind: 'call.completed',
      accepted: false,
      itemCount: null,
    }),
  ).toBe('A finished call')
})
