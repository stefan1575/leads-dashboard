import { systemClock } from '../../lib/clock.ts'
import { createServerFn } from '@tanstack/react-start'
import { agencyDashboard } from '../dashboard.ts'
import type { Dashboard } from '../dashboard.ts'
import { staffOnly } from '../guard.ts'

export type { Dashboard }

/** Every active client at a glance, and how many calls and texts wait in Unassigned. */
export const readDashboard = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(({ context }): Promise<Dashboard> =>
    agencyDashboard(context.db, systemClock.now()),
  )
