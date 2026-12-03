import { expect, test } from '@playwright/test'

import { signInWith, waitForTheApp } from './sign-in'
import { firstLink } from './where'

// The router puts the page back at the top once its first render is done. A
// click aimed lower down before then lands on whatever scrolls under it, so
// the app is ready only after that first render, however slowly it starts.
test('a link below the fold is clicked once the app is ready, however slowly it starts', async ({
  page,
}) => {
  await signInWith(page, firstLink('ready@example.test'))
  await page.setViewportSize({ width: 1440, height: 120 })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await page.goto('/unassigned', { waitUntil: 'commit' })
  await waitForTheApp(page)
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Call tracker' })
    .click()
  await expect(page).toHaveURL(/\/call-tracker$/)
})
