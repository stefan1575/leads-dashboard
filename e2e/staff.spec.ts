import { expect, test } from '@playwright/test'

import { signInWith, waitForTheApp, watchTheApp } from './sign-in'
import { firstLink } from './where'
import type { Request } from '@playwright/test'

test('the first staff member signs in, adds a person, and that person signs in', async ({
  page,
  browser,
  playwright,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await watchTheApp(page)

  // Signed out, every page leads to the sign-in page.
  await page.goto('/deliveries')
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByText('Ask a staff member')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('signed-out.png') })

  // The link `npm run add-staff` printed.
  const first = firstLink('first@example.test')
  await page.goto(first)
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('sign-in.png') })
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('first@example.test')).toBeVisible()

  // The Staff page, reached from the sidebar: its list comes from a server
  // function. (The dev server may reload a page the first time it is opened,
  // as it prepares the page's code, so a step that needs the page's code to
  // be running is tried again until it does.)
  let call: Request | undefined
  await expect(async () => {
    await page.goto('/')
    await waitForTheApp(page)
    const listCall = page.waitForRequest(
      (request) =>
        request.url().includes('/_serverFn/') && request.method() === 'GET',
      { timeout: 5000 },
    )
    await page.getByRole('link', { name: 'Staff' }).click()
    call = await listCall
  }).toPass({ timeout: 60_000 })
  await expect(page.getByRole('heading', { name: 'Staff' })).toBeVisible()
  if (call === undefined)
    throw new Error('the Staff page called its server function')

  // That server function answers the signed-in caller, and refuses one who isn't.
  const headers = { origin: baseURL ?? '', 'sec-fetch-site': 'same-origin' }
  const signedIn = await page.request.get(call.url(), { headers })
  expect(signedIn.status()).toBe(200)
  const anonymous = await playwright.request.newContext()
  const refused = await anonymous.get(call.url(), { headers, maxRedirects: 0 })
  expect(refused.status()).toBe(307)
  expect(refused.headers().location).toMatch(/\/sign-in$/)
  await anonymous.dispose()

  // Adding a person gives their one-time link.
  const linkBox = page.getByLabel('Sign-in link for second@example.test')
  await expect(async () => {
    await waitForTheApp(page)
    await page.getByLabel('Add a person').fill('Second@Example.test')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(linkBox).toHaveValue(/\/sign-in\?token=/, { timeout: 5000 })
  }).toPass({ timeout: 60_000 })
  await expect(
    page.getByRole('cell', { name: 'second@example.test' }),
  ).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('staff.png') })
  const second = await linkBox.inputValue()

  // That person signs in with it, in a browser of their own.
  const theirs = await browser.newContext()
  const theirPage = await theirs.newPage()
  await signInWith(theirPage, second)
  await expect(theirPage.getByText('second@example.test')).toBeVisible()

  // A used link doesn't work again.
  const reuse = await browser.newContext()
  const reusePage = await reuse.newPage()
  await reusePage.goto(first)
  await reusePage.getByRole('button', { name: 'Sign in' }).click()
  await expect(reusePage.getByRole('alert')).toContainText(
    "That link doesn't work",
  )
  await reuse.close()

  // Removed, they are signed out, and their way back in is gone.
  const row = page.getByRole('row').filter({ hasText: 'second@example.test' })
  await row.getByRole('button', { name: 'Remove…' }).click()
  await row.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(
    page.getByRole('cell', { name: 'second@example.test' }),
  ).toHaveCount(0)

  await theirPage.getByRole('link', { name: 'Deliveries' }).click()
  await expect(theirPage).toHaveURL(/\/sign-in$/)
  await theirPage.goto('/staff')
  await expect(theirPage).toHaveURL(/\/sign-in$/)
  await theirs.close()
})
