import { describe, expect, it } from 'vitest'

import {
  agencyMatches,
  clientName,
  nameMatches,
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
