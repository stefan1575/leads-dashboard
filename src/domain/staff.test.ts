import { describe, expect, it } from 'vitest'

import {
  linkExpiresAt,
  linkStatus,
  normalEmail,
  sessionExpiresAt,
} from './staff'

const madeAt = new Date('2026-03-01T09:00:00Z')
const link = {
  expiresAt: linkExpiresAt(madeAt),
  usedAt: null,
  staffRemovedAt: null,
}

describe('a sign-in link', () => {
  it('works until a day after it was made', () => {
    expect(linkStatus(link, new Date('2026-03-02T08:59:59Z'))).toBe('works')
    expect(linkStatus(link, new Date('2026-03-02T09:00:00Z'))).toBe('expired')
  })

  it('works once', () => {
    const used = { ...link, usedAt: new Date('2026-03-01T10:00:00Z') }
    expect(linkStatus(used, new Date('2026-03-01T10:00:01Z'))).toBe('used')
  })

  it("doesn't work for a person removed from the staff", () => {
    const removed = { ...link, staffRemovedAt: new Date('2026-03-01T09:30Z') }
    expect(linkStatus(removed, new Date('2026-03-01T10:00:00Z'))).toBe(
      'removed',
    )
  })
})

describe('a sign-in', () => {
  it('lasts 30 days', () => {
    expect(sessionExpiresAt(madeAt).toISOString()).toBe(
      '2026-03-31T09:00:00.000Z',
    )
  })
})

describe('an email address', () => {
  it('is one person however it is typed', () => {
    expect(normalEmail('  Jo.Smith@Example.TEST ')).toBe(
      'jo.smith@example.test',
    )
  })

  it('is refused when it is not an address', () => {
    expect(normalEmail('jo')).toBeNull()
    expect(normalEmail('jo@example')).toBeNull()
    expect(normalEmail('jo smith@example.test')).toBeNull()
  })
})
