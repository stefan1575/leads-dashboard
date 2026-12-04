// Reads every connection's call tracker now and then on a schedule, with the clock's time.
import type { Clock } from '../../lib/clock.ts'
import type { Db } from '../../lib/db.ts'
import { readAll } from './read.ts'

/** Starts reading every `everyMs` milliseconds, one read at a time; returns a function that stops it. */
export function readOnSchedule(
  db: Db,
  clock: Clock,
  everyMs: number,
): () => void {
  let running: Promise<void> | null = null
  const tick = (): void => {
    if (running) return
    running = readAll(db, clock.now())
      .catch((failure: unknown) => {
        console.error('the scheduled read failed', failure)
      })
      .finally(() => {
        running = null
      })
  }
  tick()
  const timer = setInterval(tick, everyMs)
  return () => {
    clearInterval(timer)
  }
}
