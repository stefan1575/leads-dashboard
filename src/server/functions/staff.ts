import { createServerFn } from '@tanstack/react-start'
import { getRequestUrl } from '@tanstack/react-start/server'
import { everyRow, secretDb } from '../db.ts'
import { staffOnly } from '../guard.ts'
import { stringField } from './input.ts'
import type { Staff } from '../session.ts'
import { StaffRefused, addStaff, removeStaff } from '../staff.ts'

export interface StaffMember {
  userId: string
  email: string
}

export type AddResult =
  | { added: true; email: string; link: string }
  | { added: false; refusedBecause: string }

export type RemoveResult =
  { removed: true } | { removed: false; refusedBecause: string }

/** The signed-in staff member. */
export const currentStaff = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(({ context }): Staff => context.staff)

/** Everyone who is staff of the signed-in staff member's agency, by email. */
export const listStaff = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(async ({ context }): Promise<StaffMember[]> => {
    const staff = await everyRow((from, to) =>
      context.db
        .rpc('my_agency_staff')
        .order('email')
        .order('user_id')
        .range(from, to),
    )
    return staff.map((row) => ({ userId: row.user_id, email: row.email }))
  })

/** Adds a person to the agency's staff, or makes a staff member a new link, and returns the link to hand them. */
export const addStaffMember = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ email: stringField(data, 'email') }))
  .handler(async ({ context, data }): Promise<AddResult> => {
    try {
      const added = await addStaff(
        secretDb(),
        context.agencyId,
        data.email,
        getRequestUrl().origin,
      )
      return { added: true, email: added.email, link: added.link }
    } catch (error) {
      if (error instanceof StaffRefused)
        return { added: false, refusedBecause: error.message }
      throw error
    }
  })

/** Removes a person from the agency's staff, which signs them out everywhere. Nobody removes themselves. */
export const removeStaffMember = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ userId: stringField(data, 'userId') }))
  .handler(async ({ context, data }): Promise<RemoveResult> => {
    if (data.userId === context.staff.userId)
      return { removed: false, refusedBecause: 'You can’t remove yourself.' }
    try {
      await removeStaff(secretDb(), context.agencyId, data.userId)
      return { removed: true }
    } catch (error) {
      if (error instanceof StaffRefused)
        return { removed: false, refusedBecause: error.message }
      throw error
    }
  })
