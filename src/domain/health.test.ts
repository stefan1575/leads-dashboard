import { describe, expect, test } from 'vitest'

import {
  answerWords,
  anyFailing,
  apiChain,
  chainFindings,
  failedApiPart,
  maskSecrets,
  nextState,
  webhookFindings,
} from './health'
import type { PartState } from './health'

describe('one request checks its parts in order', () => {
  test('a failure marks the parts before it OK and the ones after it not reached', () => {
    expect(
      chainFindings(
        apiChain,
        { part: 'rateLimit', message: 'Too many' },
        { reach: 'Answered' },
      ).map(({ part, status }) => [part, status]),
    ).toEqual([
      ['reach', 'ok'],
      ['apiKey', 'ok'],
      ['rateLimit', 'failing'],
      ['timedRead', 'notReached'],
      ['recordings', 'notReached'],
    ])
  })

  test('with no failure every part is OK', () => {
    expect(
      chainFindings(apiChain, null, {}).every((f) => f.status === 'ok'),
    ).toBe(true)
  })

  test.each([
    [{ kind: 'unreachable', message: 'no answer' } as const, 'reach'],
    [
      {
        kind: 'answered',
        httpStatus: 401,
        accepted: false,
        message: 'Invalid',
      } as const,
      'apiKey',
    ],
    [
      {
        kind: 'answered',
        httpStatus: 403,
        accepted: false,
        message: 'Forbidden',
      } as const,
      'apiKey',
    ],
    [
      {
        kind: 'answered',
        httpStatus: 429,
        accepted: false,
        message: 'Slow down',
      } as const,
      'rateLimit',
    ],
    [
      {
        kind: 'answered',
        httpStatus: 500,
        accepted: false,
        message: 'Broken',
      } as const,
      'timedRead',
    ],
    [
      {
        kind: 'answered',
        httpStatus: 200,
        accepted: false,
        message: 'Wrong shape',
      } as const,
      'timedRead',
    ],
  ])('%o fails %s', (outcome, part) => {
    expect(failedApiPart(outcome)?.part).toBe(part)
  })

  test('an accepted answer fails no part', () => {
    expect(
      failedApiPart({
        kind: 'answered',
        httpStatus: 200,
        accepted: true,
        message: '',
      }),
    ).toBeNull()
  })
})

describe('the webhook', () => {
  test('a call the API listed that no webhook brought fails it, and the refusal check is not reached', () => {
    expect(
      webhookFindings({
        latest: { accepted: true, refusal: null },
        unannounced: 2,
      }).map(({ part, status }) => [part, status]),
    ).toEqual([
      ['webhook', 'failing'],
      ['refused', 'notReached'],
    ])
  })

  test('a refused latest webhook fails only Refused deliveries', () => {
    const findings = webhookFindings({
      latest: { accepted: false, refusal: 'The signature does not match' },
      unannounced: 0,
    })
    expect(findings.map(({ part, status }) => [part, status])).toEqual([
      ['webhook', 'ok'],
      ['refused', 'failing'],
    ])
    expect(findings[1]?.message).toContain('The signature does not match')
  })

  test('before any webhook or call, both are OK', () => {
    expect(
      webhookFindings({ latest: null, unannounced: 0 }).every(
        (f) => f.status === 'ok',
      ),
    ).toBe(true)
  })
})

describe('secrets', () => {
  test('a secret in a message is never shown in full', () => {
    const masked = maskSecrets('Invalid API key: fake-api-key-123', [
      'fake-api-key-123',
    ])
    expect(masked).not.toContain('fake-api-key-123')
    expect(masked).toContain('fake••••')
  })

  test('a short secret is all dots', () => {
    expect(maskSecrets('key abc', ['abc'])).toBe('key ••••••••')
  })

  test("an answer's words are its error when it gives one", () => {
    expect(answerWords('{"error":"Rate limit exceeded"}')).toBe(
      'Rate limit exceeded',
    )
    expect(answerWords('Bad gateway\n')).toBe('Bad gateway')
  })
})

describe('a part over time', () => {
  const t = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute))
  const failing = { part: 'apiKey', status: 'failing', message: '401' } as const
  const ok = { part: 'apiKey', status: 'ok', message: 'fine' } as const

  test('a part first found OK is no change', () => {
    expect(nextState(undefined, ok, t(0)).change).toBeNull()
  })

  test('failing keeps the time it started failing, and healing is a change', () => {
    const first = nextState(undefined, ok, t(0)).state
    const broke = nextState(first, failing, t(1))
    expect(broke.state.since).toEqual(t(1))
    expect(broke.change).toMatchObject({ from: 'ok', to: 'failing', at: t(1) })
    const still = nextState(broke.state, failing, t(2))
    expect(still.state.since).toEqual(t(1))
    expect(still.state.checkedAt).toEqual(t(2))
    expect(still.change).toBeNull()
    const healed = nextState(still.state, ok, t(3))
    expect(healed.state.since).toBeNull()
    expect(healed.change).toMatchObject({ from: 'failing', to: 'ok' })
  })

  test('a part not reached keeps when it was last tried', () => {
    const first: PartState = nextState(undefined, ok, t(0)).state
    const skipped = nextState(
      first,
      { part: 'apiKey', status: 'notReached', message: '' },
      t(5),
    )
    expect(skipped.state.checkedAt).toEqual(t(0))
    expect(skipped.change).toMatchObject({ from: 'ok', to: 'notReached' })
  })

  test('the red mark shows only while a part is failing', () => {
    expect(anyFailing([{ status: 'ok' }, { status: 'notReached' }])).toBe(false)
    expect(anyFailing([{ status: 'ok' }, { status: 'failing' }])).toBe(true)
  })
})
