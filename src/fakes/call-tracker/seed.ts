// Makes up one account's companies, numbers, people and history from a seed. The same seed and end make the same data.
import { seeded } from './random.ts'
import type { Random } from './random.ts'
import type { Call, Company, Direction, Text, TrackingNumber } from './types.ts'

/** A call as the fake keeps it; its recording URL is added when it's served. */
export type StoredCall = Omit<Call, 'recordingUrl'> & { hasRecording: boolean }

export interface AccountData {
  companies: Company[]
  numbers: TrackingNumber[]
  calls: StoredCall[]
  texts: Text[]
}

const businessWords = [
  'Juniper Ridge',
  'Copperline',
  'Bluebell',
  'Harborview',
  'Maple Hollow',
  'Northgate',
  'Silverleaf',
  'Foxglen',
  'Riverstone',
  'Oakmere',
  'Larkspur',
  'Quillfield',
] as const
const trades = [
  'Plumbing',
  'Roofing',
  'Dental',
  'Landscaping',
  'Electric',
  'Heating & Air',
  'Auto Repair',
  'Pest Control',
] as const
const sources = [
  'Google Ads',
  'Website',
  'Yard Signs',
  'Radio',
  'Facebook Ads',
  'Mailer',
  'Google Business Profile',
  'Referral Card',
] as const
const firstNames = [
  'Avery',
  'Jordan',
  'Rowan',
  'Quinn',
  'Harper',
  'Emerson',
  'Sage',
  'Reese',
  'Dakota',
  'Marlo',
  'Tatum',
  'Ellis',
] as const
const lastNames = [
  'Brightwater',
  'Fennimore',
  'Hollis',
  'Kestrel',
  'Lindqvist',
  'Marchetti',
  'Okonkwo-Hale',
  'Pemberton',
  'Ravensworth',
  'Thistlewood',
] as const
const areaCodes = [
  '212',
  '303',
  '415',
  '512',
  '602',
  '617',
  '704',
  '808',
  '919',
  '971',
] as const
const inboundTexts = [
  'Hi, are you available this week for a quote?',
  'Can someone call me back about an estimate?',
  'Do you work weekends?',
  'Following up on my call earlier.',
  'What are your rates?',
] as const
const outboundTexts = [
  'Thanks for reaching out! We can come by Thursday morning.',
  'Hi, sorry we missed you. When is a good time to call?',
  'Happy to help. Sending over a quote today.',
] as const

/** A made-up North American number in the 555-01XX range, which is set aside for fiction. */
function fictionalNumber(random: Random, taken: Set<string>): string {
  for (;;) {
    const number = `+1${random.pick(areaCodes)}55501${String(random.int(0, 99)).padStart(2, '0')}`
    if (!taken.has(number)) {
      taken.add(number)
      return number
    }
  }
}

function distinct<T>(random: Random, items: readonly T[], count: number): T[] {
  const left = [...items]
  const chosen: T[] = []
  while (chosen.length < count && left.length > 0) {
    chosen.push(...left.splice(random.int(0, left.length - 1), 1))
  }
  return chosen
}

type Event =
  | { kind: 'call'; direction: Direction; answered: boolean }
  | { kind: 'text'; direction: Direction }

const missedIn: Event = { kind: 'call', direction: 'inbound', answered: false }
const answeredIn: Event = { kind: 'call', direction: 'inbound', answered: true }
const answeredOut: Event = {
  kind: 'call',
  direction: 'outbound',
  answered: true,
}
const textIn: Event = { kind: 'text', direction: 'inbound' }
const textOut: Event = { kind: 'text', direction: 'outbound' }

/** Histories that give every Lead state examples, taken in turn so each company has some of each. */
const histories: readonly (readonly Event[])[] = [
  // Never reached: no answer and no reply, sometimes after trying more than once.
  [missedIn],
  [missedIn, missedIn],
  [textIn, missedIn],
  // Reached: an answer or a reply, and nothing from them since.
  [answeredIn],
  [missedIn, answeredOut],
  [textIn, textOut],
  // Needs follow-up: contact, then they reached out again without an answer.
  [answeredIn, missedIn],
  [textIn, textOut, textIn],
  [missedIn, answeredOut, missedIn],
]

const minute = 60 * 1000
const hour = 60 * minute
const day = 24 * hour

/** Makes up an account from a seed, with a history in the 28 days up to `now`. */
export function makeAccount(seed: string, now: Date): AccountData {
  const random = seeded(seed)
  const end = now.getTime()
  const taken = new Set<string>()
  const companies: Company[] = []
  const numbers: TrackingNumber[] = []
  const calls: StoredCall[] = []
  const texts: Text[] = []

  const words = distinct(random, businessWords, 3)
  for (const [index, word] of words.entries()) {
    const company: Company = {
      id: `co_${String(index + 1)}`,
      name: `${word} ${random.pick(trades)}`,
    }
    companies.push(company)
    const own = distinct(random, sources, random.int(2, 3)).map(
      (source): TrackingNumber => ({
        id: `tn_${String(numbers.length + 1)}`,
        companyId: company.id,
        number: fictionalNumber(random, taken),
        source,
        active: true,
      }),
    )
    numbers.push(...own)

    for (const history of histories) {
      const customerName = `${random.pick(firstNames)} ${random.pick(lastNames)}`
      const customerNumber = fictionalNumber(random, taken)
      const trackingNumber = random.pick(own).number
      let at = end - random.int(2, 27) * day - random.int(0, 12 * 60) * minute
      for (const event of history) {
        const base = {
          companyId: company.id,
          trackingNumber,
          customerNumber,
          customerName,
          direction: event.direction,
        }
        if (event.kind === 'call') {
          calls.push({
            ...base,
            id: '',
            status: event.answered ? 'answered' : 'missed',
            startedAt: new Date(at).toISOString(),
            durationSeconds: event.answered ? random.int(45, 600) : 0,
            hasRecording: event.answered,
          })
        } else {
          texts.push({
            ...base,
            id: '',
            body: random.pick(
              event.direction === 'inbound' ? inboundTexts : outboundTexts,
            ),
            sentAt: new Date(at).toISOString(),
          })
        }
        at += random.int(20, 20 * 60) * minute
      }
    }
  }

  calls.sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  texts.sort((a, b) => a.sentAt.localeCompare(b.sentAt))
  calls.forEach((call, index) => (call.id = `ca_${String(index + 1)}`))
  texts.forEach((text, index) => (text.id = `tx_${String(index + 1)}`))
  return { companies, numbers, calls, texts }
}
