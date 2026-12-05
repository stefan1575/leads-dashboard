import { expect, test } from 'vitest'
import {
  chartWeeks,
  leadCounts,
  leadRow,
  leadState,
  leadStates,
  periodLeads,
} from '../../src/domain/lead.ts'
import type { LeadTouch, Touch } from '../../src/domain/lead.ts'
import { addCall, addText } from '../../src/fakes/call-tracker/control.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { clientLeads, leadConversation } from '../../src/server/leads.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const at = (hour: number): string =>
  new Date(Date.UTC(2026, 10, 20, hour)).toISOString()

const missedIn = (hour: number): Touch => ({
  kind: 'call',
  direction: 'inbound',
  status: 'missed',
  at: at(hour),
})
const answeredIn = (hour: number): Touch => ({
  kind: 'call',
  direction: 'inbound',
  status: 'answered',
  at: at(hour),
})
const missedOut = (hour: number): Touch => ({
  kind: 'call',
  direction: 'outbound',
  status: 'missed',
  at: at(hour),
})
const answeredOut = (hour: number): Touch => ({
  kind: 'call',
  direction: 'outbound',
  status: 'answered',
  at: at(hour),
})
const textIn = (hour: number): Touch => ({
  kind: 'text',
  direction: 'inbound',
  at: at(hour),
})
const textOut = (hour: number): Touch => ({
  kind: 'text',
  direction: 'outbound',
  at: at(hour),
})

test('a person nobody answered and the client never replied to is Never reached, however often they tried', () => {
  expect(leadState([missedIn(1)])).toBe('never-reached')
  expect(leadState([textIn(1), missedIn(2), missedIn(3)])).toBe('never-reached')
})

test('a call back from the client that nobody answered is not contact', () => {
  expect(leadState([missedIn(1), missedOut(2)])).toBe('never-reached')
})

test('an answered call either way is contact, and with nothing from the person since, Reached', () => {
  expect(leadState([answeredIn(1)])).toBe('reached')
  expect(leadState([missedIn(1), answeredOut(2)])).toBe('reached')
})

test('a reply by the client by text counts as contact', () => {
  expect(leadState([textIn(1), textOut(2)])).toBe('reached')
  expect(leadState([missedIn(1), textOut(2)])).toBe('reached')
})

test('contact, then a later unanswered call, is Needs follow-up', () => {
  expect(leadState([answeredIn(1), missedIn(2)])).toBe('needs-follow-up')
})

test('contact, then a later text from the person with no reply, is Needs follow-up; a reply makes it Reached again', () => {
  expect(leadState([textIn(1), textOut(2), textIn(3)])).toBe('needs-follow-up')
  expect(leadState([textIn(1), textOut(2), textIn(3), answeredOut(4)])).toBe(
    'reached',
  )
})

test('the state follows when things happened, not the order they are given in', () => {
  expect(leadState([missedIn(3), answeredIn(1)])).toBe('needs-follow-up')
  expect(leadState([answeredOut(3), missedIn(1)])).toBe('reached')
})

test('the three counts add up to All', () => {
  const states = [
    'reached',
    'never-reached',
    'needs-follow-up',
    'reached',
  ] as const
  const counts = leadCounts(states.map((state) => ({ state })))
  expect(counts).toEqual({
    all: 4,
    'never-reached': 1,
    'needs-follow-up': 1,
    reached: 2,
  })
  expect(leadStates.reduce((sum, state) => sum + counts[state], 0)).toBe(
    counts.all,
  )
})

test('a Lead is listed when the person reached out in the period, and is New when they first did in it', () => {
  const since = new Date(at(10))
  const touch = (made: Touch): LeadTouch => ({
    ...made,
    customerName: null,
    source: 'Radio',
  })
  const lead = { id: 'lead', number: '+15125550101' }
  expect(leadRow(lead, [touch(missedIn(1))], since)).toBeNull()
  expect(
    leadRow(lead, [touch(missedIn(1)), touch(answeredOut(11))], since),
  ).toBeNull()
  expect(
    leadRow(lead, [touch(missedIn(1)), touch(textIn(12))], since),
  ).toMatchObject({ isNew: false, state: 'never-reached' })
  expect(
    leadRow(lead, [touch(textOut(13)), touch(textIn(12))], since),
  ).toMatchObject({
    isNew: true,
    state: 'reached',
    firstAt: at(12),
    latestAt: at(13),
    source: 'Radio',
  })
})

const day = 24 * 60 * 60 * 1000
const periodEnd = new Date('2026-11-30T12:00:00Z')
const periodSince = new Date(periodEnd.getTime() - 30 * day)
const daysAgo = (days: number): string =>
  new Date(periodEnd.getTime() - days * day).toISOString()
const person = (
  id: string,
  touches: (Touch & { source?: string | null })[],
): { lead: { id: string; number: string }; touches: LeadTouch[] } => ({
  lead: { id, number: `+1512555${id.padStart(4, '0')}` },
  touches: touches.map((touch) => ({
    customerName: null,
    source: 'Radio',
    ...touch,
  })),
})
const call = (
  direction: 'inbound' | 'outbound',
  status: 'answered' | 'missed',
  days: number,
  source?: string | null,
): Touch & { source?: string | null } => ({
  kind: 'call',
  direction,
  status,
  at: daysAgo(days),
  ...(source === undefined ? {} : { source }),
})

test('a person the client only called or texted in the period is in neither the tabs nor the counts', () => {
  const leads = periodLeads(
    [
      person('1', [
        call('outbound', 'answered', 3),
        { kind: 'text', direction: 'outbound', at: daysAgo(2) },
      ]),
    ],
    periodSince,
    periodEnd,
  )
  expect(leads.rows).toEqual([])
  expect(leads.counts).toEqual(leadCounts([]))
  expect(leads.newCount).toBe(0)
  expect(leads.sources).toEqual([])
  expect(leads.weeks.every((week) => week.people === 0)).toBe(true)
})

test('a person who last reached out before the period, with an answered call from the client in it, is in neither the tabs nor the counts', () => {
  const leads = periodLeads(
    [
      person('1', [
        call('inbound', 'missed', 40),
        call('outbound', 'answered', 5),
      ]),
    ],
    periodSince,
    periodEnd,
  )
  expect(leads.rows).toEqual([])
  expect(leads.counts.all).toBe(0)
  expect(leads.weeks.every((week) => week.people === 0)).toBe(true)
})

test('the counts, New, the weeks and the Sources are all over the same people of the period', () => {
  const leads = periodLeads(
    [
      // New, never reached, on Radio; reached out twice in the last week and once three weeks back.
      person('1', [
        call('inbound', 'missed', 1),
        call('inbound', 'missed', 2),
        call('inbound', 'missed', 20),
      ]),
      // First reached out long ago on Billboard, so not New and Billboard, then again in the period, reached.
      person('2', [
        call('inbound', 'answered', 100, 'Billboard'),
        call('inbound', 'answered', 10, 'Radio'),
      ]),
      // New, needs follow-up, on a number the call tracker hasn't listed.
      person('3', [
        call('inbound', 'answered', 12, null),
        { kind: 'text', direction: 'inbound', at: daysAgo(11), source: null },
      ]),
      // Not in the period.
      person('4', [call('inbound', 'missed', 31, 'Billboard')]),
    ],
    periodSince,
    periodEnd,
  )
  expect(leads.counts).toEqual({
    all: 3,
    'never-reached': 1,
    'needs-follow-up': 1,
    reached: 1,
  })
  expect(leads.newCount).toBe(leads.rows.filter((row) => row.isNew).length)
  expect(leads.newCount).toBe(2)

  expect(leads.weeks).toHaveLength(chartWeeks)
  expect(leads.weeks.at(-1)?.end).toBe(periodEnd.toISOString())
  expect(leads.weeks[0]?.start).toBe(daysAgo(chartWeeks * 7))
  // Person 1 twice in the last week is counted once; person 2's call 100 days back is in week 15 back;
  // person 4, not in the period, still reached out 31 days back, in week 5 back.
  expect(leads.weeks.map((week) => week.people).reverse()).toEqual([
    1, 2, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0,
  ])

  expect(leads.sources).toEqual([
    { source: 'Billboard', people: 1, neverReached: 0 },
    { source: 'Radio', people: 1, neverReached: 1 },
    { source: null, people: 1, neverReached: 0 },
  ])
  const sum = (key: 'people' | 'neverReached'): number =>
    leads.sources.reduce((total, each) => total + each[key], 0)
  expect(sum('people')).toBe(leads.counts.all)
  expect(sum('neverReached')).toBe(leads.counts['never-reached'])
})

test('nothing in the period is zeros and an empty chart', () => {
  const leads = periodLeads([], periodSince, periodEnd)
  expect(leads.counts).toEqual(leadCounts([]))
  expect(leads.newCount).toBe(0)
  expect(leads.sources).toEqual([])
  expect(leads.weeks).toHaveLength(chartWeeks)
  expect(leads.weeks.every((week) => week.people === 0)).toBe(true)
})

test('one person is one Lead, however they called or texted and from whichever of the client’s numbers; every Lead is in one state; the conversation is in time order both ways', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  await readConnection(agency.admin, agency.connectionId, now)
  const staff = await newStaff(agency.id)
  const [company] = await agency.account.companies()
  if (!company) throw new Error('the account has no companies')
  const client = await addClient(staff.db, agency.id, company.name)
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: company.id },
    client.id,
  )

  const seeded = await clientLeads(staff.db, client.id, now)
  // The fake gives each company three people in each state.
  expect(seeded.counts).toEqual({
    all: 9,
    'never-reached': 3,
    'needs-follow-up': 3,
    reached: 3,
  })

  // A new person reaches out on two of the client's numbers, their number written two ways, and the
  // client texts back once.
  const numbers = (await agency.account.numbers()).filter(
    (number) => number.companyId === company.id,
  )
  const [first, second] = numbers
  if (!first || !second) throw new Error('the company has too few numbers')
  const fake = agency.account.fake
  const key = agency.account.apiKey
  await addCall(fake, key, {
    trackingNumber: first.number,
    customerNumber: '+1 (512) 555-0177',
    customerName: 'Indigo Testwell',
    direction: 'inbound',
    status: 'missed',
    startedAt: '2026-11-29T09:00:00.000Z',
  })
  await addText(fake, key, {
    trackingNumber: first.number,
    customerNumber: '+15125550177',
    direction: 'outbound',
    body: 'Sorry we missed you, when can we call?',
    sentAt: '2026-11-29T09:30:00.000Z',
  })
  await addText(fake, key, {
    trackingNumber: second.number,
    customerNumber: '512-555-0177',
    direction: 'inbound',
    body: 'Any time after noon.',
    sentAt: '2026-11-29T10:00:00.000Z',
  })
  await readConnection(agency.admin, agency.connectionId, now)

  const leads = await clientLeads(staff.db, client.id, now)
  const theirs = leads.rows.filter((row) => row.number === '+15125550177')
  expect(theirs).toHaveLength(1)
  expect(theirs[0]).toMatchObject({
    name: 'Indigo Testwell',
    state: 'needs-follow-up',
    source: first.source,
    firstAt: '2026-11-29T09:00:00.000Z',
    latestAt: '2026-11-29T10:00:00.000Z',
    isNew: true,
  })
  expect(leads.counts.all).toBe(10)
  expect(leadStates.reduce((sum, state) => sum + leads.counts[state], 0)).toBe(
    leads.counts.all,
  )
  expect(new Set(leads.rows.map((row) => row.number)).size).toBe(
    leads.rows.length,
  )

  const lead = theirs[0]
  if (!lead) throw new Error('no Lead')
  const conversation = await leadConversation(staff.db, client.id, lead.id)
  expect(
    conversation?.items.map((item) => [item.kind, item.direction, item.at]),
  ).toEqual([
    ['call', 'inbound', '2026-11-29T09:00:00.000Z'],
    ['text', 'outbound', '2026-11-29T09:30:00.000Z'],
    ['text', 'inbound', '2026-11-29T10:00:00.000Z'],
  ])

  const outsider = await newStaff((await newAgency(onTestFinished, { now })).id)
  expect(await leadConversation(outsider.db, client.id, lead.id)).toBeNull()
  expect((await clientLeads(outsider.db, client.id, now)).rows).toEqual([])
})

test('the database refuses a second Lead for the same client and number', async ({
  onTestFinished,
}) => {
  const agency = await newAgency(onTestFinished, { now })
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, agency.id, 'Larkspur Electric')
  const lead = {
    agency_id: agency.id,
    client_id: client.id,
    number: '+15125550188',
  }
  const made = await agency.admin.from('leads').insert(lead)
  expect(made.error).toBeNull()
  const again = await agency.admin.from('leads').insert(lead)
  expect(again.error?.code).toBe('23505')
})

test('a client whose only calls and texts are older than 30 days shows zeros and an empty chart, not an error', async ({
  onTestFinished,
}) => {
  // The fake's history ends in June; the agency hears from the call tracker again in November.
  const june = new Date('2026-06-01T12:00:00Z')
  const agency = await newAgency(onTestFinished, { now: june })
  await readConnection(agency.admin, agency.connectionId, june)
  const staff = await newStaff(agency.id)
  const [company] = await agency.account.companies()
  if (!company) throw new Error('the account has no companies')
  const client = await addClient(staff.db, agency.id, company.name)
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId: company.id },
    client.id,
  )
  expect(
    (await clientLeads(staff.db, client.id, june)).counts.all,
  ).toBeGreaterThan(0)

  // Read in November, the same history is older than the period, whether or not anything new came in.
  expect((await clientLeads(staff.db, client.id, now)).rows).toEqual([])
  await readConnection(agency.admin, agency.connectionId, now)
  const leads = await clientLeads(staff.db, client.id, now)
  expect(leads.until).toBe(now.toISOString())
  expect(leads.rows).toEqual([])
  expect(leads.counts).toEqual(leadCounts([]))
  expect(leads.newCount).toBe(0)
  expect(leads.sources).toEqual([])
  expect(leads.weeks).toHaveLength(chartWeeks)
  expect(leads.weeks.every((week) => week.people === 0)).toBe(true)
})
