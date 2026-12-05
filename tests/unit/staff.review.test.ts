import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { secretDb } from '../../src/server/db.ts'
import { signInWithLink, staffSession } from '../../src/server/session.ts'
import { StaffRefused, addStaff, removeStaff } from '../../src/server/staff.ts'
import { newAgencyWithoutFake } from '../support/agencies.ts'

const app = 'http://app.test'

const newBareAgency = async (): Promise<string> =>
  (await newAgencyWithoutFake()).id

const newEmail = (): string => `${randomUUID()}@test.local`

/** The token in a link add-staff made. */
function tokenOf(link: string): string {
  const url = new URL(link)
  expect(url.origin + url.pathname).toBe(`${app}/sign-in`)
  return url.searchParams.get('token') ?? ''
}

test('a one-time link signs its person in as staff of the agency once; used again, it does not', async () => {
  const agencyId = await newBareAgency()
  const email = newEmail()
  const added = await addStaff(
    secretDb(),
    agencyId,
    ` ${email.toUpperCase()} `,
    app,
  )
  expect(added.email).toBe(email)

  const tokens = await signInWithLink(tokenOf(added.link))
  if (!tokens) throw new Error('the link did not sign them in')
  const session = await staffSession(tokens)
  expect(session?.staff).toEqual({
    userId: added.userId,
    email,
    agencyId,
    agencyName: expect.stringMatching(/^Test Agency /) as unknown,
  })

  expect(await signInWithLink(tokenOf(added.link))).toBeNull()
})

test('a new link for a staff member replaces their old one', async () => {
  const agencyId = await newBareAgency()
  const email = newEmail()
  const first = await addStaff(secretDb(), agencyId, email, app)
  const second = await addStaff(secretDb(), agencyId, email, app)
  expect(second.userId).toBe(first.userId)
  expect(await signInWithLink(tokenOf(first.link))).toBeNull()
  expect(await signInWithLink(tokenOf(second.link))).not.toBeNull()
})

test('a person who is staff of another agency is refused, and no link is made for them', async () => {
  const theirs = await newBareAgency()
  const other = await newBareAgency()
  const email = newEmail()
  const added = await addStaff(secretDb(), theirs, email, app)
  await expect(addStaff(secretDb(), other, email, app)).rejects.toThrow(
    StaffRefused,
  )
  // Their own link still works: the refusal made no new one in its place.
  expect(await signInWithLink(tokenOf(added.link))).not.toBeNull()
})

test('something that is not an email is refused', async () => {
  const agencyId = await newBareAgency()
  await expect(
    addStaff(secretDb(), agencyId, 'not an email', app),
  ).rejects.toThrow(StaffRefused)
})

test('a removed person is signed out and can’t get back in', async () => {
  const agencyId = await newBareAgency()
  const removed = await addStaff(secretDb(), agencyId, newEmail(), app)
  const tokens = await signInWithLink(tokenOf(removed.link))
  if (!tokens) throw new Error('the link did not sign them in')
  const unusedLink = await addStaff(secretDb(), agencyId, removed.email, app)

  await removeStaff(secretDb(), agencyId, removed.userId)

  expect(await staffSession(tokens)).toBeNull()
  expect(
    await staffSession({
      accessToken: undefined,
      refreshToken: tokens.refreshToken,
    }),
  ).toBeNull()
  expect(await signInWithLink(tokenOf(unusedLink.link))).toBeNull()
})

test('a staff member of one agency can’t remove another agency’s staff', async () => {
  const theirs = await newBareAgency()
  const other = await newBareAgency()
  const person = await addStaff(secretDb(), theirs, newEmail(), app)
  await expect(removeStaff(secretDb(), other, person.userId)).rejects.toThrow(
    StaffRefused,
  )
  expect(await signInWithLink(tokenOf(person.link))).not.toBeNull()
})

test('an expired access token is renewed with the refresh token', async () => {
  const agencyId = await newBareAgency()
  const person = await addStaff(secretDb(), agencyId, newEmail(), app)
  const tokens = await signInWithLink(tokenOf(person.link))
  if (!tokens) throw new Error('the link did not sign them in')
  const session = await staffSession({
    accessToken: 'not-a-valid-token',
    refreshToken: tokens.refreshToken,
  })
  expect(session?.staff.userId).toBe(person.userId)
  expect(session?.renewed?.refreshToken).toBeTruthy()
})

test('nobody signed in is nobody', async () => {
  expect(
    await staffSession({ accessToken: undefined, refreshToken: undefined }),
  ).toBeNull()
  expect(await signInWithLink('')).toBeNull()
  expect(await signInWithLink('made-up-token')).toBeNull()
})

test('concurrent invitations to the same agency keep one staff member and return links', async () => {
  const agencyId = await newBareAgency()
  const email = newEmail()
  const invitations = await Promise.allSettled([
    addStaff(secretDb(), agencyId, email, app),
    addStaff(secretDb(), agencyId, email, app),
  ])
  const refusals = invitations.flatMap((result) =>
    result.status === 'rejected' ? [String(result.reason)] : [],
  )
  expect(refusals).toEqual([])
  const userIds = invitations.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value.userId] : [],
  )
  expect(new Set(userIds).size).toBe(1)
})
