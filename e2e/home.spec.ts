import { expect, test } from '@playwright/test'

import { signInWith } from './sign-in'
import { firstLink } from './where'

test('the home page shows the app name', async ({ page }) => {
  await signInWith(page, firstLink('home@example.test'))
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Leads Dashboard' }),
  ).toBeVisible()
})
