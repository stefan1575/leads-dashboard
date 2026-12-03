import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getApp } from '#/server/app'
import { currentStaff, endSession, signedInStaff } from '#/server/staff/session'
import {
  NotAnEmail,
  addStaff,
  listStaff,
  removeStaff,
  signInPath,
} from '#/server/staff/staff'
import type { StaffMember } from '#/server/staff/staff'

/** Who is signed in; null on the sign-in page, the only page outside the guard. */
export const whoIsSignedIn = createServerFn({ method: 'GET' }).handler(
  (): Promise<StaffMember | null> => currentStaff(),
)

export interface StaffRow {
  id: number
  email: string
  addedAt: string
  addedBy: string | null
}

/** Everyone on the staff, in the order they were added. */
export const listStaffMembers = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Array<StaffRow>> => {
    const { db } = await getApp()
    const rows = await listStaff(db)
    return rows.map((row) => ({ ...row, addedAt: row.addedAt.toISOString() }))
  },
)

export type AddResult =
  | { added: true; email: string; link: string }
  | { added: false; problem: string }

/** Puts a person on the staff and makes the one-time link to hand them, as a path on this app. */
export const addStaffMember = createServerFn({ method: 'POST' })
  .validator(z.object({ email: z.string() }))
  .handler(async ({ data }): Promise<AddResult> => {
    const by = await signedInStaff()
    const { db } = await getApp()
    try {
      const { staff, token } = await addStaff(db, {
        email: data.email,
        addedBy: by.id,
        now: new Date(),
      })
      return { added: true, email: staff.email, link: signInPath(token) }
    } catch (error) {
      if (error instanceof NotAnEmail)
        return { added: false, problem: error.message }
      throw error
    }
  })

/** Takes a person off the staff and signs them out everywhere. Nobody removes themselves. */
export const removeStaffMember = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }): Promise<void> => {
    const by = await signedInStaff()
    if (by.id === data.id) throw new Error("You can't remove yourself")
    const { db } = await getApp()
    await removeStaff(db, data.id, new Date())
  })

/** Ends this browser's sign-in. */
export const signOutHere = createServerFn({ method: 'POST' }).handler(
  (): Promise<void> => endSession(),
)
