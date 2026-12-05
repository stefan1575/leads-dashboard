import { expect, test } from '@playwright/test'
import { addClient } from '../../src/server/clients.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { changeSetup } from '../../src/server/setup.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')
const originalKey = 'made-up-original-jobs-key'
const replacementKey = 'made-up-replacement-jobs-key'

test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL')
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, now, 'Fernhill Plumbing')
  await changeSetup(
    staff.db,
    client.id,
    {
      jobs: { system: 'Fernhill Jobs', access: 'api', key: originalKey },
    },
    now,
  )
  const { data } = await staff.db.auth.getSession()
  if (!data.session) throw new Error('the staff member is not signed in')
  await page
    .context()
    .addCookies([
      { name: sessionCookie, value: data.session.access_token, url: baseURL },
    ])
  await page.goto(`/clients/${client.id}/setup`)
})

test('a previously saved jobs key is absent on page load', async ({ page }) => {
  await expect(page.getByLabel('Replace key')).toHaveValue('')
  expect(await page.content()).not.toContain(originalKey)
})

test('the jobs form clears a replacement key after saving it', async ({
  page,
}) => {
  const key = page.getByLabel('Replace key')
  await key.fill(replacementKey)
  await page.getByRole('button', { name: 'Save jobs system' }).click()
  await expect(page.getByRole('table', { name: 'History' })).toContainText(
    'Replaced (hidden)',
  )
  await expect(key).toHaveValue('')
})
