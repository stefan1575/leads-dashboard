import { describe, expect, test } from 'vitest'

import {
  changedFields,
  changedNumberParts,
  detailFields,
  lines,
  ringsTo,
  shownInMoreThanOnePlace,
  valueText,
} from './setup'
import type { BusinessDetails } from './setup'

describe('a list typed one per line', () => {
  test('keeps each item once, in one form, and drops empty lines', () => {
    expect(
      lines('  Google Ads \n\nTruck   wrap\r\ngoogle ads\n  \nYard signs'),
    ).toEqual(['Google Ads', 'Truck wrap', 'Yard signs'])
  })
})

describe('the number a tracking number rings', () => {
  test('is written in E.164', () => {
    expect(ringsTo('(512) 555-0100')).toBe('+15125550100')
    expect(ringsTo('+44 20 7946 0958')).toBe('+442079460958')
  })

  test('may be left empty', () => {
    expect(ringsTo('   ')).toBe('')
  })

  test("is refused when it can't be read as a phone number", () => {
    expect(ringsTo('the office')).toBeNull()
    expect(ringsTo('555-0100')).toBeNull()
  })
})

describe('a number shown in more than one place', () => {
  test('is flagged; one shown in one place or nowhere is not', () => {
    expect(
      shownInMoreThanOnePlace({
        shownWhere: ['Google Ads', 'Truck wrap'],
        ringsTo: '',
      }),
    ).toBe(true)
    expect(
      shownInMoreThanOnePlace({ shownWhere: ['Google Ads'], ringsTo: '' }),
    ).toBe(false)
    expect(shownInMoreThanOnePlace({ shownWhere: [], ringsTo: '' })).toBe(false)
  })
})

describe('what changed', () => {
  const before: BusinessDetails = {
    name: 'Acme Roofing',
    active: true,
    trade: '',
    serviceArea: 'Austin',
    sites: ['acme.test'],
    ownerName: '',
  }

  test('is each part that differs, in order, with its value before and after', () => {
    expect(
      changedFields(detailFields, before, {
        ...before,
        active: false,
        trade: 'Roofing',
        sites: ['acme.test', 'acme-roofing.test'],
      }),
    ).toEqual([
      { field: 'active', before: true, after: false },
      { field: 'trade', before: '', after: 'Roofing' },
      {
        field: 'sites',
        before: ['acme.test'],
        after: ['acme.test', 'acme-roofing.test'],
      },
    ])
  })

  test('is nothing when every part is the same, lists compared by value', () => {
    expect(
      changedFields(detailFields, before, { ...before, sites: ['acme.test'] }),
    ).toEqual([])
  })
})

test('a value reads as the History shows it', () => {
  expect(valueText(true)).toBe('Yes')
  expect(valueText(false)).toBe('No')
  expect(valueText(['a.test', 'b.test'])).toBe('a.test, b.test')
  expect(valueText(null)).toBe('')
})

describe('the parts of a number an editor changed', () => {
  const from = { shownWhere: ['Yard sign'], ringsTo: '+15125550199' }

  test('leave out a part only reformatted', () => {
    expect(
      changedNumberParts(from, {
        shownWhere: '  yard sign\n',
        ringsTo: '(512) 555-0199',
      }),
    ).toEqual({ shownWhere: ['yard sign'] })
    expect(
      changedNumberParts(from, {
        shownWhere: 'Yard   sign',
        ringsTo: '(512) 555-0199',
      }),
    ).toEqual({})
  })

  test('hold a part read differently, and nothing when Rings to is not a number', () => {
    expect(
      changedNumberParts(from, { shownWhere: 'Yard sign', ringsTo: '' }),
    ).toEqual({ ringsTo: '' })
    expect(
      changedNumberParts(from, { shownWhere: 'Yard sign', ringsTo: 'soon' }),
    ).toBeNull()
  })
})
