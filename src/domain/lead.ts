// What a Lead is: one person to one client, known by their phone number in one
// form (E.164), in exactly one state, worked out from their calls and texts.

/** The states, in the order their tabs are shown. */
export const leadStates = [
  'never-reached',
  'needs-follow-up',
  'reached',
] as const

/** A Lead's state. Every tab, count and chart is worked out from `leadState`, so the counts always add up. */
export type LeadState = (typeof leadStates)[number]

export const stateLabel: Record<LeadState, string> = {
  'never-reached': 'Never reached',
  'needs-follow-up': 'Needs follow-up',
  reached: 'Reached',
}

/** What `leadState` needs to know of a call or text. */
export interface Touch {
  kind: 'call' | 'text'
  direction: 'inbound' | 'outbound'
  /** Calls only. */
  status: 'answered' | 'missed' | null
  /** ISO 8601. */
  occurredAt: string
}

/** Whether a call or text is contact between the person and the client: an answered call either way, or a reply by text from the client. */
export const isContact = (touch: Touch): boolean =>
  touch.kind === 'call'
    ? touch.status === 'answered'
    : touch.direction === 'outbound'

/** Whether the person called or texted and was not answered by it: a missed call or a text from them. */
const isWaiting = (touch: Touch): boolean =>
  touch.direction === 'inbound' && !isContact(touch)

/**
 * A Lead's state from all their calls and texts, in any order.
 * Never reached: no call was answered and the client never replied.
 * Needs follow-up: there has been contact, and the person has since called or
 * texted without an answer or reply.
 * Reached: there has been contact and nothing from the person is waiting.
 */
export function leadState(touches: ReadonlyArray<Touch>): LeadState {
  const inOrder = [...touches].sort((a, b) =>
    a.occurredAt.localeCompare(b.occurredAt),
  )
  let lastContact = -1
  inOrder.forEach((touch, index) => {
    if (isContact(touch)) lastContact = index
  })
  if (lastContact === -1) return 'never-reached'
  return inOrder.slice(lastContact + 1).some(isWaiting)
    ? 'needs-follow-up'
    : 'reached'
}

/**
 * A phone number in one form, E.164, so one person is one Lead however the
 * number was written. A number of 10 digits is taken as North American; one
 * that can't be read as a phone number is kept as it was given, trimmed.
 */
export function personNumber(written: string): string {
  const trimmed = written.trim()
  const digits = trimmed.replace(/\D/g, '')
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15)
    return `+${digits}`
  if (trimmed.startsWith('00') && digits.length >= 10 && digits.length <= 17)
    return `+${digits.slice(2)}`
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return trimmed
}

/**
 * A phone number in E.164, or null when what was written can't be read as one.
 * Only digits and the marks a number is written with count as one, so an
 * extension or a letter is refused instead of being folded into the digits.
 */
export function phoneNumber(written: string): string | null {
  if (!/^\s*\+?[\d\s().-]+$/.test(written)) return null
  const number = personNumber(written)
  return /^\+[1-9]\d{7,14}$/.test(number) ? number : null
}

/** Which Leads a tab lists: all, or those in one state. */
export const leadTabs = ['all', ...leadStates] as const

export type LeadTab = (typeof leadTabs)[number]

export const tabLabel = (tab: LeadTab): string =>
  tab === 'all' ? 'All' : stateLabel[tab]

/** The tab asked for in a page's address, else All. */
export const leadTab = (asked: unknown): LeadTab =>
  leadTabs.find((tab) => tab === asked) ?? 'all'

/** How many Leads each tab lists. All is the sum of the three states, since every Lead is in exactly one. */
export function tabCounts(
  leads: ReadonlyArray<{ state: LeadState }>,
): Record<LeadTab, number> {
  const counts: Record<LeadTab, number> = {
    all: 0,
    'never-reached': 0,
    'needs-follow-up': 0,
    reached: 0,
  }
  for (const { state } of leads) {
    counts[state] += 1
    counts.all += 1
  }
  return counts
}

/** Whether a Lead is New: their first call or text to the client, at `firstInAt`, is in the period. */
export const isNew = (firstInAt: string, periodStart: Date): boolean =>
  new Date(firstInAt).getTime() >= periodStart.getTime()

/** A tab in a page's address: left out for All. */
export const tabSearch = (tab: LeadTab): { tab?: LeadState } =>
  tab === 'all' ? {} : { tab }
