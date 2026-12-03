import { describe, expect, it } from 'vitest'

import {
  agencyMatches,
  clientName,
  nameMatches,
  pageNumber,
  pagerLinks,
  periodStart,
  switcherGroups,
} from './client'
import type { SwitcherClient } from './client'

const client = (
  id: number,
  name: string,
  active: boolean,
  companies: number,
): SwitcherClient => ({ id, name, active, companies })

const clients = [
  client(1, 'Zeta Plumbing', true, 1),
  client(2, 'Acme Roofing', true, 2),
  client(3, 'Brightside HVAC', true, 0),
  client(4, 'Old Mill Electric', false, 1),
  client(5, 'Café Corner', false, 0),
]

const names = (typed?: string) =>
  switcherGroups(clients, typed).map(({ group, clients: listed }) => [
    group,
    listed.map((c) => c.name),
  ])

describe('the switcher', () => {
  it('lists clients with a company, then those without, then inactive ones, each by name', () => {
    expect(names()).toEqual([
      ['Clients', ['Acme Roofing', 'Zeta Plumbing']],
      ['No company linked yet', ['Brightside HVAC']],
      ['Inactive clients', ['Café Corner', 'Old Mill Electric']],
    ])
  })

  it('finds clients by what is typed, whatever the case or accents, and drops empty groups', () => {
    expect(names('cafe')).toEqual([['Inactive clients', ['Café Corner']]])
    expect(names('  ROOF  acme ')).toEqual([['Clients', ['Acme Roofing']]])
    expect(names('nobody')).toEqual([])
  })

  it('finds Agency by its name', () => {
    expect(agencyMatches('')).toBe(true)
    expect(agencyMatches('agen')).toBe(true)
    expect(agencyMatches('acme')).toBe(false)
  })

  it('matches every typed word somewhere in the name', () => {
    expect(nameMatches('Acme Roofing', 'roof')).toBe(true)
    expect(nameMatches('Acme Roofing', 'roof zeta')).toBe(false)
  })
})

describe("a client's name", () => {
  it('is trimmed to single spaces, and is not empty', () => {
    expect(clientName('  Acme   Roofing ')).toBe('Acme Roofing')
    expect(clientName('   ')).toBeNull()
  })
})

describe('the period every client page shows', () => {
  it('begins 30 days before now', () => {
    expect(periodStart(new Date('2026-03-31T12:00:00Z'))).toEqual(
      new Date('2026-03-01T12:00:00Z'),
    )
  })
})

describe('a page number', () => {
  it('is a whole number from 1, and anything else is the first page', () => {
    expect(pageNumber(3)).toBe(3)
    expect([0, -2, 1.5, '2', undefined].map(pageNumber)).toEqual([
      1, 1, 1, 1, 1,
    ])
  })
})

describe('pagerLinks', () => {
  it('links nowhere when one page holds them all', () => {
    expect(pagerLinks(3, 1, 200)).toEqual({ newer: null, next: null })
  })
  it('links to the next page while more remain', () => {
    expect(pagerLinks(201, 1, 200)).toEqual({ newer: null, next: 2 })
    expect(pagerLinks(401, 2, 200)).toEqual({ newer: 1, next: 3 })
    expect(pagerLinks(201, 2, 200)).toEqual({ newer: 1, next: null })
  })
  it('links a page past the end back to the last page with any', () => {
    expect(pagerLinks(150, 2, 200)).toEqual({ newer: 1, next: null })
    expect(pagerLinks(450, 9, 200)).toEqual({ newer: 3, next: null })
    expect(pagerLinks(0, 4, 200)).toEqual({ newer: 1, next: null })
  })
})
