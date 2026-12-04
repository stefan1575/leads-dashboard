import { createServerFn } from '@tanstack/react-start'

import { getApp } from '#/server/app'
import { healthFailing, readHealth } from '#/server/health/health'
import type { HealthPart, HealthStatus } from '#/domain/health'

export interface PartRow {
  part: HealthPart
  /** Null for a part never checked yet. */
  status: HealthStatus | null
  checkedAt: string | null
  message: string
  since: string | null
}

export interface ChangeRow {
  part: HealthPart
  at: string
  from: HealthStatus | null
  to: HealthStatus
  message: string
}

const iso = (date: Date | null): string | null =>
  date === null ? null : date.toISOString()

/** Each part between the call tracker and the app as the newest check left it, and the recent changes, newest first. */
export const getHealth = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ parts: Array<PartRow>; changes: Array<ChangeRow> }> => {
    const { db } = await getApp()
    const { parts, changes } = await readHealth(db)
    return {
      parts: parts.map(({ part, state }) => ({
        part,
        status: state?.status ?? null,
        checkedAt: iso(state?.checkedAt ?? null),
        message: state?.message ?? '',
        since: iso(state?.since ?? null),
      })),
      changes: changes.map((change) => ({
        part: change.part,
        at: change.at.toISOString(),
        from: change.from,
        to: change.to,
        message: change.message,
      })),
    }
  },
)

/** Whether some part is failing, for the red mark on Health in the menu. */
export const isHealthFailing = createServerFn({ method: 'GET' }).handler(
  async (): Promise<boolean> => {
    const { db } = await getApp()
    return healthFailing(db)
  },
)

/** Reads the call tracker and checks every part on the spot. */
export const checkHealthNow = createServerFn({ method: 'POST' }).handler(
  async (): Promise<void> => {
    const { checkNow } = await getApp()
    await checkNow()
  },
)
