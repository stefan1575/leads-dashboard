// The signed-in staff member of the request being handled, from its cookie.

import {
  deleteCookie,
  getCookie,
  setCookie,
} from '@tanstack/react-start/server'

import { getApp } from '#/server/app'
import { signOut, staffForSession } from './staff'
import type { StaffMember } from './staff'

const cookieName = 'staff_session'

/** Who sent this request, or null when nobody on the staff is signed in. */
export async function currentStaff(): Promise<StaffMember | null> {
  const session = getCookie(cookieName)
  if (session === undefined) return null
  const { db } = await getApp()
  return staffForSession(db, session, new Date())
}

/** Who sent this request. The guard has let it through, so somebody did. */
export async function signedInStaff(): Promise<StaffMember> {
  const staff = await currentStaff()
  if (staff === null) throw new Error('Sign in first')
  return staff
}

/** Keeps a new sign-in in the browser it was made in. */
export function keepSession(session: string, expiresAt: Date): void {
  setCookie(cookieName, session, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    expires: expiresAt,
  })
}

/** Ends this browser's sign-in. */
export async function endSession(): Promise<void> {
  const session = getCookie(cookieName)
  if (session !== undefined) {
    const { db } = await getApp()
    await signOut(db, session)
  }
  deleteCookie(cookieName, { path: '/' })
}
