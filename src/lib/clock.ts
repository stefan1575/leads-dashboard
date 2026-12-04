/** The time, given to code that needs it. Only this module reads the real clock. */
export interface Clock {
  now: () => Date
}

export const systemClock: Clock = { now: () => new Date() }
