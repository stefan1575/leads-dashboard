import { createServerFn } from '@tanstack/react-start'

import { getApp } from '#/server/app'
import { dashboardOf } from '#/server/dashboard/dashboard'
import type { Dashboard } from '#/server/dashboard/dashboard'

export type { Dashboard }

/** The agency's Dashboard: every active client at a glance, and what waits in Unassigned. */
export const getDashboard = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Dashboard> => {
    const { db } = await getApp()
    return dashboardOf(db, new Date())
  },
)
