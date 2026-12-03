// Who may get in: the agency's staff. There are no passwords and no email: a
// staff member makes a one-time sign-in link for a person and hands it over.

/** How long a sign-in link works after it is made. */
export const signInLinkHours = 24

/** How long a sign-in lasts before the person needs a new link. */
export const sessionDays = 30

const hour = 60 * 60 * 1000

/** When a link made at `madeAt` stops working. */
export function linkExpiresAt(madeAt: Date): Date {
  return new Date(madeAt.getTime() + signInLinkHours * hour)
}

/** When a sign-in made at `signedInAt` ends. */
export function sessionExpiresAt(signedInAt: Date): Date {
  return new Date(signedInAt.getTime() + sessionDays * 24 * hour)
}

export interface SignInLink {
  expiresAt: Date
  usedAt: Date | null
  /** When its person was removed from the staff, if they were. */
  staffRemovedAt: Date | null
}

export type LinkStatus = 'works' | 'used' | 'expired' | 'removed'

/** Whether a link signs its person in now. It works once, before it expires, for a person still on the staff. */
export function linkStatus(link: SignInLink, now: Date): LinkStatus {
  if (link.staffRemovedAt !== null) return 'removed'
  if (link.usedAt !== null) return 'used'
  if (now.getTime() >= link.expiresAt.getTime()) return 'expired'
  return 'works'
}

/**
 * An email address in one form, so one person is one staff member however
 * it's typed: trimmed and in lower case. Null for what isn't an address.
 */
export function normalEmail(input: string): string | null {
  const email = input.trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}
