// A client's Activity: its calls and texts of the period, under a heading per day.
import type { ListedMessage } from './message.ts'
import type { RecordingState } from './recording.ts'

/** How many days back from now every client page shows. */
export const periodDays = 30

/** The start of the period that ends at `now`: the last 30 days. */
export function periodStart(now: Date): Date {
  return new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000)
}

/** A call or text as Activity lists it: with its number's Source, and for a call, its recording. */
export type ActivityItem = ListedMessage & {
  /** The name the call tracker gives the number it came in on; null for a number it hasn't listed. */
  source: string | null
  recording: RecordingState
}

/** One day's calls and texts, newest first. `day` is its date in UTC, as YYYY-MM-DD. */
export interface ActivityDay {
  day: string
  items: ActivityItem[]
}

/** Calls and texts under the UTC day each happened on, the newest day first and the newest first in each. */
export function byDay(items: readonly ActivityItem[]): ActivityDay[] {
  const days = new Map<string, ActivityItem[]>()
  const newestFirst = [...items].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id),
  )
  for (const item of newestFirst) {
    const day = new Date(item.at).toISOString().slice(0, 10)
    const known = days.get(day)
    if (known) known.push(item)
    else days.set(day, [item])
  }
  return [...days].map(([day, dayItems]) => ({ day, items: dayItems }))
}
