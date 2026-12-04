// The made-up world: companies, their tracking numbers, the people who reach
// them, and the calls and texts between them. Every name and business here is
// invented, and every phone number is in the 555-0100 to 555-0199 range that is
// set aside for fiction.

import { createRandom } from './random.ts'
import type { Random } from './random.ts'

export interface Company {
  id: string
  name: string
}

export interface TrackingNumber {
  id: string
  companyId: string
  /** E.164, e.g. +15125550142. */
  number: string
  /** The name the call tracker gives the number, e.g. "Google Ads". */
  source: string
  /** Whether the number still takes calls at the call tracker. */
  active: boolean
}

export interface Person {
  companyId: string
  name: string
  number: string
}

export type Direction = 'inbound' | 'outbound'

export interface Call {
  id: string
  companyId: string
  trackingNumberId: string
  trackingNumber: string
  source: string
  /** The other party: the caller for inbound calls, the callee for outbound. */
  contactNumber: string
  contactName: string
  direction: Direction
  status: 'answered' | 'missed'
  startedAt: string
  /** When the call ended and the call tracker listed it; `since` on /v1/calls filters by this. */
  finishedAt: string
  durationSeconds: number
  /** Answered calls have a recording, fetched at /v1/recordings/<call id>. */
  hasRecording: boolean
}

export interface Text {
  id: string
  companyId: string
  trackingNumberId: string
  trackingNumber: string
  source: string
  contactNumber: string
  direction: Direction
  body: string
  sentAt: string
}

export interface World {
  companies: Array<Company>
  numbers: Array<TrackingNumber>
  /** The numbers calls and texts come in on: not those nobody has called yet. */
  inUse: Array<TrackingNumber>
  people: Array<Person>
  calls: Array<Call>
  texts: Array<Text>
}

/** How a person's history with a company goes, so every Lead state has examples. */
export const scenarios = [
  'never-reached',
  'answered-first-time',
  'called-back',
  'texted-back',
  'needs-follow-up',
  'repeat-caller',
] as const
export type Scenario = (typeof scenarios)[number]

const businessNames = [
  'Bramblewood Plumbing',
  'Copperleaf Roofing Co.',
  'Tidewater Pool Care',
  'Hollow Pine Garage Doors',
  'Larkspur Family Dental',
  'Quillfeather HVAC',
  'Marigold Lane Landscaping',
  'Ironkettle Pest Control',
]

const sources = [
  'Google Ads',
  'Google Business Profile',
  'Website',
  'Facebook Ads',
  'Yard Signs',
  'Direct Mail',
  'Truck Wrap',
]

const firstNames = [
  'Avery',
  'Brin',
  'Calla',
  'Dorian',
  'Elsie',
  'Fenwick',
  'Greer',
  'Hollis',
  'Ines',
  'Jory',
  'Kestrel',
  'Linnea',
  'Marlo',
  'Nell',
  'Oren',
  'Pella',
  'Quin',
  'Rowan',
  'Sable',
  'Tamsin',
  'Ulla',
  'Vesper',
  'Wren',
  'Yarrow',
]

const lastNames = [
  'Ashdown',
  'Brackett',
  'Coldwell',
  'Dunmore',
  'Everly',
  'Fairbrook',
  'Glenning',
  'Halloway',
  'Ivers',
  'Juniper',
  'Kettering',
  'Lowell',
  'Merriweather',
  'Northcott',
  'Oakhurst',
  'Pembry',
]

const areaCodes = ['206', '303', '312', '404', '512', '615', '702', '919']

const inboundTexts = [
  'Hi, do you have any openings this week?',
  'How much would a quote cost?',
  'I called earlier, can someone get back to me?',
  'Is Saturday possible?',
  'Do you service my area?',
  'Still waiting to hear back about my appointment.',
]

const outboundTexts = [
  'Thanks for reaching out! We can come by Thursday morning.',
  'Sorry we missed your call. When is a good time to talk?',
  'Here is your quote. Let us know if you have questions.',
  'You are confirmed for tomorrow at 10am.',
]

const minute = 60_000
const hour = 60 * minute
const day = 24 * hour

/** Makes the world for a seed. Who exists depends only on the seed; when things happened is counted back from `now`. */
export function createWorld(seed: number, now: Date): World {
  const random = createRandom(seed)
  const usedNumbers = new Set<string>()
  const fictionalNumber = (areaCode: string): string => {
    for (;;) {
      const number = `+1${areaCode}5550${String(random.int(100, 199))}`
      if (!usedNumbers.has(number)) {
        usedNumbers.add(number)
        return number
      }
    }
  }

  const companies: Array<Company> = []
  const numbers: Array<TrackingNumber> = []
  const people: Array<Person> = []
  const plans: Array<{
    person: Person
    scenario: Scenario
    recent: boolean
  }> = []

  const names = random.shuffle(businessNames).slice(0, 4)
  const codes = random.shuffle(areaCodes)
  names.forEach((name, index) => {
    const company: Company = { id: `co_${String(index + 1)}`, name }
    companies.push(company)
    const areaCode = codes[index] ?? '555'
    for (const source of random.shuffle(sources).slice(0, random.int(2, 3))) {
      numbers.push({
        id: `num_${String(numbers.length + 1)}`,
        companyId: company.id,
        number: fictionalNumber(areaCode),
        source,
        active: true,
      })
    }
    const personCount = random.int(8, 12)
    const companyScenarios = random.shuffle(scenarios)
    for (let i = 0; i < personCount; i++) {
      const person: Person = {
        companyId: company.id,
        name: `${random.pick(firstNames)} ${random.pick(lastNames)}`,
        number: fictionalNumber(areaCode),
      }
      people.push(person)
      const planned = companyScenarios[i]
      plans.push({
        person,
        scenario: planned ?? random.pick(scenarios),
        // One of each scenario plays out in the last 30 days, the window a client page shows.
        recent: planned !== undefined,
      })
    }
  })

  const history = new Recorder(random, numbers)
  for (const { person, scenario, recent } of plans) {
    playScenario(history, random, person, scenario, now, recent)
  }
  const { calls, texts } = history.finish()
  const inUse = [...numbers]

  // Numbers nobody has called yet, made after everything else so the rest of
  // the world stays as it was for a seed: each company gets a new one, and
  // every other company also has an old one that no longer takes calls.
  companies.forEach((company, index) => {
    const own = numbers.filter((n) => n.companyId === company.id)
    const areaCode = own[0]?.number.slice(2, 5) ?? '555'
    const unused = sources.filter((s) => !own.some((n) => n.source === s))
    const add = (active: boolean): void => {
      numbers.push({
        id: `num_${String(numbers.length + 1)}`,
        companyId: company.id,
        number: fictionalNumber(areaCode),
        source: random.pick(unused.length > 0 ? unused : sources),
        active,
      })
    }
    add(true)
    if (index % 2 === 1) add(false)
  })
  return { companies, numbers, inUse, people, calls, texts }
}

type DraftCall = Omit<Call, 'id'>
type DraftText = Omit<Text, 'id'>

/** Collects made-up calls and texts, then numbers them in time order. */
export class Recorder {
  private readonly calls: Array<DraftCall> = []
  private readonly texts: Array<DraftText> = []
  private readonly random: Random
  private readonly numbers: ReadonlyArray<TrackingNumber>

  constructor(random: Random, numbers: ReadonlyArray<TrackingNumber>) {
    this.random = random
    this.numbers = numbers
  }

  /** The tracking number a person uses: one per person, so their conversation stays on it. */
  numberFor(person: Person): TrackingNumber {
    const own = this.numbers.filter((n) => n.companyId === person.companyId)
    let hash = 0
    for (const char of person.number)
      hash = (hash * 31 + char.charCodeAt(0)) | 0
    const number = own[Math.abs(hash) % own.length]
    if (number === undefined) throw new Error('a company without numbers')
    return number
  }

  call(
    person: Person,
    direction: Direction,
    status: Call['status'],
    at: number,
  ): DraftCall {
    const number = this.numberFor(person)
    const durationSeconds =
      status === 'answered' ? this.random.int(30, 600) : this.random.int(0, 25)
    const draft: DraftCall = {
      companyId: person.companyId,
      trackingNumberId: number.id,
      trackingNumber: number.number,
      source: number.source,
      contactNumber: person.number,
      contactName: person.name,
      direction,
      status,
      startedAt: new Date(at).toISOString(),
      finishedAt: new Date(at + durationSeconds * 1000).toISOString(),
      durationSeconds,
      hasRecording: status === 'answered',
    }
    this.calls.push(draft)
    return draft
  }

  text(person: Person, direction: Direction, at: number): DraftText {
    const number = this.numberFor(person)
    const draft: DraftText = {
      companyId: person.companyId,
      trackingNumberId: number.id,
      trackingNumber: number.number,
      source: number.source,
      contactNumber: person.number,
      direction,
      body: this.random.pick(
        direction === 'inbound' ? inboundTexts : outboundTexts,
      ),
      sentAt: new Date(at).toISOString(),
    }
    this.texts.push(draft)
    return draft
  }

  finish(): { calls: Array<Call>; texts: Array<Text> } {
    const byTime =
      <T>(time: (item: T) => string) =>
      (a: T, b: T) =>
        time(a).localeCompare(time(b))
    const calls = [...this.calls]
      .sort(byTime((c) => c.startedAt))
      .map((call, index) => ({ id: callId(index + 1), ...call }))
    const texts = [...this.texts]
      .sort(byTime((t) => t.sentAt))
      .map((text, index) => ({ id: textId(index + 1), ...text }))
    return { calls, texts }
  }
}

export const callId = (sequence: number): string =>
  `CA${String(sequence).padStart(6, '0')}`
export const textId = (sequence: number): string =>
  `SM${String(sequence).padStart(6, '0')}`

function playScenario(
  history: Recorder,
  random: Random,
  person: Person,
  scenario: Scenario,
  now: Date,
  recent: boolean,
): void {
  // Start between 3 and 40 days ago, or 3 and 27 for a recent one; every scenario ends within 3 days of its start.
  let at = now.getTime() - random.int(3 * day, (recent ? 27 : 40) * day)
  const later = (min: number, max: number): number => {
    at += random.int(min, max)
    return at
  }
  switch (scenario) {
    case 'never-reached': {
      history.call(person, 'inbound', 'missed', at)
      if (random.chance(0.5))
        history.call(person, 'inbound', 'missed', later(hour, day))
      if (random.chance(0.5))
        history.text(person, 'inbound', later(minute, hour))
      return
    }
    case 'answered-first-time': {
      history.call(person, 'inbound', 'answered', at)
      return
    }
    case 'called-back': {
      history.call(person, 'inbound', 'missed', at)
      history.call(person, 'outbound', 'answered', later(10 * minute, 6 * hour))
      return
    }
    case 'texted-back': {
      history.text(person, 'inbound', at)
      history.text(person, 'outbound', later(5 * minute, 3 * hour))
      if (random.chance(0.5))
        history.text(person, 'inbound', later(minute, hour))
      if (random.chance(0.5))
        history.text(person, 'outbound', later(minute, hour))
      return
    }
    case 'needs-follow-up': {
      history.call(person, 'inbound', 'answered', at)
      history.call(person, 'inbound', 'missed', later(day, 2 * day))
      return
    }
    case 'repeat-caller': {
      history.call(person, 'inbound', 'answered', at)
      history.call(person, 'inbound', 'answered', later(hour, day))
      history.call(person, 'inbound', 'answered', later(hour, day))
      return
    }
  }
}
