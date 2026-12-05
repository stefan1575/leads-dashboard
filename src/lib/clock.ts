// The one place the app reads the time. Everything else is given a Clock or a Date.

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
