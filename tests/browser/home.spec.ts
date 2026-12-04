import { expect, test } from '@playwright/test'

test('the home page welcomes the user', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Welcome to TanStack Start' }),
  ).toBeVisible()
})
