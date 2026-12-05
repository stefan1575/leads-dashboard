import { systemClock } from '../../lib/clock.ts'
import { createServerFn } from '@tanstack/react-start'
import { clientActivity } from '../activity.ts'
import type { Activity } from '../activity.ts'
import { staffOnly } from '../guard.ts'
import { stringField } from './input.ts'

export type { Activity }

/** A client's calls and texts of the last 30 days, by day. */
export const listClientActivity = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ clientId: stringField(data, 'clientId') }))
  .handler(({ context, data }): Promise<Activity> =>
    clientActivity(context.db, data.clientId, systemClock.now()),
  )
