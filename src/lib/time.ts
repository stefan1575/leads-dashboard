// Periods and how a moment reads: worked out here and nowhere else, so every page, server and browser
// agree on what "the last 30 days" holds and how a time is written.

/** From `start` up to and including `end`. */
export interface Period {
  start: Date;
  end: Date;
}

const dayMs = 24 * 60 * 60 * 1000;

/** The `days` days that end at `now`: the caller reads `now` once, so one page sees one period. */
export function lastDays(now: Date, days: number): Period {
  if (!Number.isInteger(days) || days < 1)
    throw new Error(`a period is whole days, not ${String(days)}`);
  return { start: new Date(now.getTime() - days * dayMs), end: now };
}

export function within(period: Period, at: Date): boolean {
  return at.getTime() >= period.start.getTime() && at.getTime() <= period.end.getTime();
}

/**
 * A moment as people read it, in the time zone given: always the same words for the same moment and
 * zone, whatever the server's or the browser's own zone and language.
 */
export function formatMoment(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}

/** A day as people read it, in the time zone given. */
export function formatDay(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(at);
}
