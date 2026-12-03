import { describe, expect, it } from 'vitest'

import { byDay } from './activity'
import {
  byteRange,
  recordingGone,
  recordingState,
  unreadableTries,
} from './recording'

const answers = (...statuses: Array<number>) =>
  statuses.map((httpStatus) => ({ httpStatus }))

describe('recordingGone', () => {
  it('gives up at once when the call tracker says it is gone', () => {
    expect(recordingGone(answers(404))).toBe(true)
    expect(recordingGone(answers(410))).toBe(true)
  })

  it('keeps asking while only the API as a whole is refusing', () => {
    expect(recordingGone(answers(401, 403, 429, 429, 500, 502, 503))).toBe(
      false,
    )
  })

  it('gives up after a few answers that are not a recording', () => {
    const notAudio = Array.from({ length: unreadableTries }, () => 200)
    expect(recordingGone(answers(...notAudio.slice(1)))).toBe(false)
    expect(recordingGone(answers(...notAudio))).toBe(true)
  })
})

describe('recordingState', () => {
  it('plays a copy, whatever was refused before it', () => {
    expect(
      recordingState({
        hasRecording: true,
        copied: true,
        refused: answers(404),
      }),
    ).toBe('copied')
  })

  it('is none for a call without one, waiting until copied, gone once given up', () => {
    expect(
      recordingState({ hasRecording: false, copied: false, refused: [] }),
    ).toBe('none')
    expect(
      recordingState({
        hasRecording: true,
        copied: false,
        refused: answers(429),
      }),
    ).toBe('waiting')
    expect(
      recordingState({
        hasRecording: true,
        copied: false,
        refused: answers(404),
      }),
    ).toBe('gone')
  })
})

describe('byteRange', () => {
  it('is the whole body without a range', () => {
    expect(byteRange(null, 100)).toBeNull()
    expect(byteRange('bytes=0-1,5-6', 100)).toBeNull()
  })

  it('reads a start, a start and end, and a suffix', () => {
    expect(byteRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 })
    expect(byteRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 })
    expect(byteRange('bytes=90-200', 100)).toEqual({ start: 90, end: 99 })
    expect(byteRange('bytes=-30', 100)).toEqual({ start: 70, end: 99 })
  })

  it('cannot give what starts past the end', () => {
    expect(byteRange('bytes=100-', 100)).toBe('unsatisfiable')
  })
})

describe('byDay', () => {
  const at = (iso: string) => ({ occurredAt: iso })
  const utcDay = (when: Date) => when.toISOString().slice(0, 10)

  it('puts each day under one heading, keeping the order given', () => {
    const items = [
      at('2026-11-03T18:00:00Z'),
      at('2026-11-03T09:00:00Z'),
      at('2026-11-01T12:00:00Z'),
    ]
    expect(byDay(items, utcDay)).toEqual([
      { day: '2026-11-03', items: items.slice(0, 2) },
      { day: '2026-11-01', items: items.slice(2) },
    ])
  })
})
