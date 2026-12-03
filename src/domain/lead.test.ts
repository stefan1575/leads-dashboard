import { describe, expect, it } from 'vitest'

import { isNew, leadState, leadTab, personNumber, tabCounts } from './lead'
import type { Touch } from './lead'

const at = (hour: number): string =>
  new Date(Date.UTC(2026, 10, 1, hour)).toISOString()

const missedCall = (hour: number): Touch => ({
  kind: 'call',
  direction: 'inbound',
  status: 'missed',
  occurredAt: at(hour),
})
const answeredCall = (hour: number): Touch => ({
  kind: 'call',
  direction: 'inbound',
  status: 'answered',
  occurredAt: at(hour),
})
const callBack = (
  hour: number,
  status: 'answered' | 'missed' = 'answered',
): Touch => ({
  kind: 'call',
  direction: 'outbound',
  status,
  occurredAt: at(hour),
})
const textIn = (hour: number): Touch => ({
  kind: 'text',
  direction: 'inbound',
  status: null,
  occurredAt: at(hour),
})
const textBack = (hour: number): Touch => ({
  kind: 'text',
  direction: 'outbound',
  status: null,
  occurredAt: at(hour),
})

describe('a Lead is Never reached', () => {
  it('when their calls were all missed and nobody replied', () => {
    expect(leadState([missedCall(1), missedCall(2), textIn(3)])).toBe(
      'never-reached',
    )
  })

  it('when the client only tried calling back and missed them', () => {
    expect(leadState([missedCall(1), callBack(2, 'missed')])).toBe(
      'never-reached',
    )
  })
})

describe('a Lead is Reached', () => {
  it('when their call was answered', () => {
    expect(leadState([answeredCall(1)])).toBe('reached')
  })

  it('when the client called back and they answered', () => {
    expect(leadState([missedCall(1), callBack(2)])).toBe('reached')
  })

  it('when the client replied by text: a reply by text counts as contact', () => {
    expect(leadState([textIn(1), textBack(2)])).toBe('reached')
  })

  it('when every call after contact was answered too', () => {
    expect(
      leadState([answeredCall(1), answeredCall(2), answeredCall(3)]),
    ).toBe('reached')
  })

  it('when what they sent after contact was answered in turn', () => {
    expect(leadState([answeredCall(1), missedCall(2), textBack(3)])).toBe(
      'reached',
    )
  })
})

describe('a Lead Needs follow-up', () => {
  it('after contact, then a later unanswered call', () => {
    expect(leadState([answeredCall(1), missedCall(30)])).toBe(
      'needs-follow-up',
    )
  })

  it('after contact by text, then a later text from them with no reply', () => {
    expect(leadState([textIn(1), textBack(2), textIn(3)])).toBe(
      'needs-follow-up',
    )
  })

  it('whatever order their calls and texts are given in', () => {
    expect(leadState([missedCall(30), answeredCall(1)])).toBe(
      'needs-follow-up',
    )
  })

  it('when the client only tried calling back since, and missed them', () => {
    expect(
      leadState([answeredCall(1), missedCall(2), callBack(3, 'missed')]),
    ).toBe('needs-follow-up')
  })
})

describe('a phone number in one form', () => {
  it.each([
    ['+15125550142', '+15125550142'],
    ['(512) 555-0142', '+15125550142'],
    ['512.555.0142', '+15125550142'],
    ['1 512 555 0142', '+15125550142'],
    [' +1 (512) 555-0142 ', '+15125550142'],
    ['+44 20 7946 0958', '+442079460958'],
    ['0044 20 7946 0958', '+442079460958'],
  ])('%s is %s', (written, e164) => {
    expect(personNumber(written)).toBe(e164)
  })

  it('keeps what is not a phone number as it was given', () => {
    expect(personNumber(' Anonymous ')).toBe('Anonymous')
  })
})

describe("a client's Leads by tab", () => {
  it('the three states add up to All', () => {
    const counts = tabCounts([
      { state: 'reached' },
      { state: 'never-reached' },
      { state: 'reached' },
      { state: 'needs-follow-up' },
    ])
    expect(counts).toEqual({
      all: 4,
      'never-reached': 1,
      'needs-follow-up': 1,
      reached: 2,
    })
  })

  it('a tab asked for that is not one is All', () => {
    expect(leadTab('reached')).toBe('reached')
    expect(leadTab('nonsense')).toBe('all')
    expect(leadTab(undefined)).toBe('all')
  })
})

describe('a Lead is New', () => {
  const periodStart = new Date(at(10))
  it('when they first reached out in the period', () => {
    expect(isNew(at(10), periodStart)).toBe(true)
    expect(isNew(at(12), periodStart)).toBe(true)
  })
  it('not when they first reached out before it', () => {
    expect(isNew(at(9), periodStart)).toBe(false)
  })
})
