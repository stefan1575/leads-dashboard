// A Lead: one person who reached out to a client, in exactly one state, with their conversation.
import type { ActivityItem } from './activity.ts'
import type { Direction } from './message.ts'

/** Every Lead is in exactly one of these, and every tab, count and chart is computed from `leadState`. */
export type LeadState = 'never-reached' | 'needs-follow-up' | 'reached'

export const leadStates: readonly LeadState[] = [
  'never-reached',
  'needs-follow-up',
  'reached',
]

export const leadStateNames: Record<LeadState, string> = {
  'never-reached': 'Never reached',
  'needs-follow-up': 'Needs follow-up',
  reached: 'Reached',
}

/** What `leadState` reads of a call or text. */
export type Touch =
  | {
      kind: 'call'
      direction: Direction
      status: 'answered' | 'missed'
      at: string
    }
  | { kind: 'text'; direction: Direction; at: string }

/** Contact: a call someone answered, either way, or a reply from the client by text. */
function isContact(touch: Touch): boolean {
  return touch.kind === 'call'
    ? touch.status === 'answered'
    : touch.direction === 'outbound'
}

/** Something from the person that nobody answered: a missed call from them, or their text. */
function isWaiting(touch: Touch): boolean {
  return touch.direction === 'inbound' && !isContact(touch)
}

/**
 * The one state a Lead is in, from its calls and texts in any order.
 * Never reached: no call was answered and the client never replied.
 * Needs follow-up: there has been contact, and the person has since called or texted without an answer or reply.
 * Reached: there has been contact and nothing from the person is waiting.
 */
export function leadState(touches: readonly Touch[]): LeadState {
  const inOrder = [...touches].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at),
  )
  let contacted = false
  let waiting = false
  for (const touch of inOrder) {
    if (isContact(touch)) {
      contacted = true
      waiting = false
    } else if (isWaiting(touch)) waiting = true
  }
  if (!contacted) return 'never-reached'
  return waiting ? 'needs-follow-up' : 'reached'
}

/** A Lead as its client's Leads list it. */
export interface LeadRow {
  id: string
  /** The person's number in E.164. */
  number: string
  /** The newest name the call tracker gave the person, if any. */
  name: string | null
  state: LeadState
  /** The Source of the number the person first reached out on; null for a number the call tracker hasn't listed. */
  source: string | null
  firstAt: string
  latestAt: string
  /** The person first reached out in the period. */
  isNew: boolean
}

/** A call or text with what a Lead's row is made from. */
export type LeadTouch = Touch & {
  customerName: string | null
  source: string | null
}

/**
 * A Lead's row from all its calls and texts, or null when the person didn't call or text from
 * `since` on, so it isn't listed for the period.
 */
export function leadRow(
  lead: { id: string; number: string },
  touches: readonly LeadTouch[],
  since: Date,
): LeadRow | null {
  const inOrder = [...touches].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at),
  )
  const fromThem = inOrder.filter((touch) => touch.direction === 'inbound')
  const first = inOrder[0]
  const latest = inOrder.at(-1)
  const firstFromThem = fromThem[0]
  const latestFromThem = fromThem.at(-1)
  if (
    !first ||
    !latest ||
    !firstFromThem ||
    !latestFromThem ||
    Date.parse(latestFromThem.at) < since.getTime()
  )
    return null
  return {
    id: lead.id,
    number: lead.number,
    name:
      inOrder.findLast((touch) => touch.customerName !== null)?.customerName ??
      null,
    state: leadState(inOrder),
    source: firstFromThem.source,
    firstAt: first.at,
    latestAt: latest.at,
    isNew: Date.parse(firstFromThem.at) >= since.getTime(),
  }
}

/** How many Leads are in each state, and in all; the three always add up to all. */
export type LeadCounts = Record<LeadState | 'all', number>

export function leadCounts(
  rows: readonly Pick<LeadRow, 'state'>[],
): LeadCounts {
  const counts: LeadCounts = {
    all: rows.length,
    'never-reached': 0,
    'needs-follow-up': 0,
    reached: 0,
  }
  for (const row of rows) counts[row.state] += 1
  return counts
}

/** A Lead's conversation: every call and text, oldest first. */
export type Conversation = ActivityItem[]

export function inTimeOrder(items: readonly ActivityItem[]): Conversation {
  return [...items].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id),
  )
}

/** How many weeks the weekly chart covers, counted back from the period's end. */
export const chartWeeks = 26

const weekMs = 7 * 24 * 60 * 60 * 1000

/**
 * One week of the weekly chart: the people who called or texted the client in it, each once, whether or
 * not they did again in the period.
 */
export interface WeekCount {
  /** The week runs after `start` up to and including `end`. */
  start: string
  end: string
  people: number
}

/** One Source: the period's people who first reached out on it, and how many of them were never reached. */
export interface SourceCount {
  /** Null for a number the call tracker hasn't listed. */
  source: string | null
  people: number
  neverReached: number
}

/** A client's Leads of the period and every figure about them, all from the same rows. */
export interface PeriodLeads {
  /** The Leads who called or texted in the period, the latest contact first. */
  rows: LeadRow[]
  /** The tabs' counts and the cards' four numbers alike. */
  counts: LeadCounts
  /** How many of the rows are New. */
  newCount: number
  /** The last 26 weeks, oldest first; every week is empty when nobody is in the period. */
  weeks: WeekCount[]
  /** Each Source of the rows, the most people first; its people add up to All and its Never reached to that tab. */
  sources: SourceCount[]
}

/**
 * The period's Leads, from each of a client's Leads with all its calls and texts, as at `until`, the
 * period's end. Only people who called or texted since the period's start are in it, and every count
 * and Source is over those same people. The weeks count everyone who reached out in each of them, from
 * all of the client's calls and texts, unless nobody is in the period.
 */
export function periodLeads(
  people: readonly {
    lead: { id: string; number: string }
    touches: readonly LeadTouch[]
  }[],
  since: Date,
  until: Date,
): PeriodLeads {
  const listed = people
    .map(({ lead, touches }) => ({
      row: leadRow(lead, touches, since),
      touches,
    }))
    .filter(
      (person): person is { row: LeadRow; touches: readonly LeadTouch[] } =>
        person.row !== null,
    )
    .sort(
      (a, b) =>
        Date.parse(b.row.latestAt) - Date.parse(a.row.latestAt) ||
        a.row.id.localeCompare(b.row.id),
    )
  const rows = listed.map((person) => person.row)

  const end = until.getTime()
  const weeks: WeekCount[] = Array.from({ length: chartWeeks }, (_, index) => ({
    start: new Date(end - (chartWeeks - index) * weekMs).toISOString(),
    end: new Date(end - (chartWeeks - 1 - index) * weekMs).toISOString(),
    people: 0,
  }))
  for (const { touches } of rows.length === 0 ? [] : people) {
    const reachedOutIn = new Set<number>()
    for (const touch of touches) {
      if (touch.direction !== 'inbound') continue
      const ago = end - Date.parse(touch.at)
      if (ago < 0) continue
      // A touch exactly a week back belongs to the older week, which ends there.
      const weeksAgo = Math.max(0, Math.ceil(ago / weekMs) - 1)
      if (weeksAgo < chartWeeks) reachedOutIn.add(chartWeeks - 1 - weeksAgo)
    }
    for (const index of reachedOutIn) {
      const week = weeks[index]
      if (week) week.people += 1
    }
  }

  const bySource = new Map<string | null, SourceCount>()
  for (const row of rows) {
    const known = bySource.get(row.source) ?? {
      source: row.source,
      people: 0,
      neverReached: 0,
    }
    known.people += 1
    if (row.state === 'never-reached') known.neverReached += 1
    bySource.set(row.source, known)
  }
  const sources = [...bySource.values()].sort(
    (a, b) =>
      b.people - a.people ||
      (a.source === null ? 1 : 0) - (b.source === null ? 1 : 0) ||
      (a.source ?? '').localeCompare(b.source ?? ''),
  )

  return {
    rows,
    counts: leadCounts(rows),
    newCount: rows.filter((row) => row.isNew).length,
    weeks,
    sources,
  }
}
