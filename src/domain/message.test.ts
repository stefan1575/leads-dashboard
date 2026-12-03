import { describe, expect, it } from 'vitest'

import { replaces } from './message'

describe('which version of a Message is shown', () => {
  it("the API's version replaces the webhook's, whichever came first", () => {
    expect(
      replaces(
        { channel: 'api', deliveryId: 1 },
        { channel: 'webhook', deliveryId: 2 },
      ),
    ).toBe(true)
    expect(
      replaces(
        { channel: 'webhook', deliveryId: 3 },
        { channel: 'api', deliveryId: 2 },
      ),
    ).toBe(false)
  })

  it('on the same channel, the later delivery wins', () => {
    expect(
      replaces(
        { channel: 'api', deliveryId: 5 },
        { channel: 'api', deliveryId: 4 },
      ),
    ).toBe(true)
    expect(
      replaces(
        { channel: 'api', deliveryId: 4 },
        { channel: 'api', deliveryId: 5 },
      ),
    ).toBe(false)
    expect(
      replaces(
        { channel: 'webhook', deliveryId: 2 },
        { channel: 'webhook', deliveryId: 1 },
      ),
    ).toBe(true)
  })
})
