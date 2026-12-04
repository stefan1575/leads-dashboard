import { expect, test } from 'vitest'
import { readableProfiles, saveOwnProfile } from '../../src/lib/profiles.ts'
import { newUser } from '../support/users.ts'

test('a user reads back the profile they saved', async () => {
  const user = await newUser()
  const saved = await saveOwnProfile(user.db, 'Robin Example')
  expect(await readableProfiles(user.db)).toEqual([saved])
})

test("a user can't see another user's profile", async () => {
  const owner = await newUser()
  const other = await newUser()
  await saveOwnProfile(owner.db, 'Owner Example')
  expect(await readableProfiles(other.db)).toEqual([])
})
