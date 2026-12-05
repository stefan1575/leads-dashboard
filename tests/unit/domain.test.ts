import { expect, test } from 'vitest'
import { clientName, switcherChoices } from '../../src/domain/client.ts'
import type { ClientSummary, SwitcherChoices } from '../../src/domain/client.ts'
import { contents } from '../../src/domain/delivery.ts'
import type { DeliverySummary } from '../../src/domain/delivery.ts'
import { replacesHeldVersion } from '../../src/domain/message.ts'
import { changedDetails, changedNumber } from '../../src/domain/setup.ts'
import type { ClientDetails } from '../../src/domain/setup.ts'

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

test('the switcher lists Agency, then active clients with a company linked, then inactive clients, each by name, and finds by what is typed', () => {
  const client = (
    name: string,
    active: boolean,
    companies: string[],
  ): ClientSummary => ({ id: name, name, active, companies })
  const clients = [
    client('Oakmere Roofing', true, ['co_2']),
    client('bluebell Dental', true, ['co_1']),
    client('Foxglen Plumbing', true, []),
    client('Larkspur Electric', false, []),
    client('Copperline Auto', false, ['co_3']),
  ]
  const names = (choices: SwitcherChoices) => ({
    agency: choices.agency,
    linked: choices.linked.map((each) => each.name),
    inactive: choices.inactive.map((each) => each.name),
  })
  expect(names(switcherChoices(clients, ''))).toEqual({
    agency: true,
    linked: ['bluebell Dental', 'Oakmere Roofing'],
    inactive: ['Copperline Auto', 'Larkspur Electric'],
  })
  expect(names(switcherChoices(clients, '  OAK '))).toEqual({
    agency: false,
    linked: ['Oakmere Roofing'],
    inactive: [],
  })
  expect(names(switcherChoices(clients, 'age'))).toEqual({
    agency: true,
    linked: [],
    inactive: [],
  })
  expect(names(switcherChoices(clients, 'foxglen'))).toEqual({
    agency: false,
    linked: [],
    inactive: [],
  })
})

test('a client’s name is kept trimmed, with single spaces, and an empty one is none', () => {
  expect(clientName('  Juniper   Ridge  Plumbing ')).toBe(
    'Juniper Ridge Plumbing',
  )
  expect(clientName('   ')).toBeNull()
})

const savedDetails: ClientDetails = {
  name: 'Alder Plumbing',
  active: true,
  trade: '',
  serviceArea: 'North side',
  sites: ['alder.example'],
  ownerName: '',
}

test('a details save carries only what was changed from what was saved', () => {
  expect(
    changedDetails(savedDetails, {
      name: ' Alder  Plumbing ',
      active: true,
      trade: '',
      serviceArea: 'North side',
      sites: 'alder.example\n',
      ownerName: 'Rosa Quill',
    }),
  ).toEqual({ ownerName: 'Rosa Quill' })
  expect(
    changedDetails(savedDetails, {
      name: 'Alder Plumbing',
      active: false,
      trade: 'Plumbing',
      serviceArea: '',
      sites: 'alder.example\nalder-two.example',
      ownerName: '',
    }),
  ).toEqual({
    active: false,
    trade: 'Plumbing',
    serviceArea: '',
    sites: ['alder.example', 'alder-two.example'],
  })
})

test('a number save carries only what was changed about it', () => {
  const saved = {
    connectionId: 'c1',
    number: '+15550100991',
    shownWhere: ['Yard signs'],
    ringsTo: '+15550100100',
  }
  expect(
    changedNumber(saved, { shownWhere: 'Yard signs', ringsTo: '+15550100100' }),
  ).toEqual({ connectionId: 'c1', number: '+15550100991' })
  expect(
    changedNumber(saved, {
      shownWhere: 'Yard signs\nWebsite footer',
      ringsTo: '+15550100100',
    }),
  ).toEqual({
    connectionId: 'c1',
    number: '+15550100991',
    shownWhere: ['Yard signs', 'Website footer'],
  })
})
