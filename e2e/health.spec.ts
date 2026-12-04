import { expect, test } from '@playwright/test'

import { signInWith, waitForTheApp, watchTheApp } from './sign-in'
import { fakePort, firstLink } from './where'
import type { Page } from '@playwright/test'

const switches = `http://localhost:${String(fakePort)}/control/switches`

const parts = (page: Page) => page.getByRole('table', { name: 'Parts' })
const part = (page: Page, name: string) =>
  parts(page).getByRole('row', { name: new RegExp(`^${name}`) })
const mark = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('img', { name: 'Something is failing' })

/** Clicks Check now and waits for the checks to finish. */
async function checkNow(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(page.getByRole('button', { name: 'Check now' })).toBeEnabled({
    timeout: 30_000,
  })
}

test('a part broken with a switch shows red on Health and in every menu, and its healing is logged', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await signInWith(page, firstLink('health@example.test'))

  // A client of its own, to see the red mark from a client's menu.
  const client = 'Health Test Roofing'
  await expect(async () => {
    await page.goto('/clients')
    await waitForTheApp(page)
    await page.getByLabel('Add a client').fill(client)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('link', { name: client })).toBeVisible({
      timeout: 5000,
    })
  }).toPass({ timeout: 60_000 })
  const clientHref = await page
    .getByRole('link', { name: client })
    .getAttribute('href')
  if (clientHref === null) throw new Error('the client has no link')

  // With the fake healthy, every part is OK. Another test may have just sent
  // a badly signed webhook, which the fake's next one makes good.
  await page.goto('/health')
  await waitForTheApp(page)
  await expect(async () => {
    await checkNow(page)
    await expect(parts(page).getByText('OK', { exact: true })).toHaveCount(7, {
      timeout: 1000,
    })
  }).toPass({ timeout: 60_000 })
  await expect(mark(page)).toHaveCount(0)
  await page.screenshot({
    path: test.info().outputPath('health-ok.png'),
    fullPage: true,
  })

  // Break the API key.
  try {
    expect(
      (await request.put(switches, { data: { refuseApiKey: true } })).ok(),
    ).toBe(true)
    await checkNow(page)
    await expect(part(page, 'API key')).toContainText('Failing')
    await expect(part(page, 'API key')).toContainText(
      'The call tracker answered 401: Invalid API key',
    )
    await expect(part(page, 'Reaching the call tracker')).toContainText(
      'The call tracker answered',
    )
    for (const after of ['Rate limit', 'Timed read', 'Recording downloads'])
      await expect(part(page, after)).toContainText('Not reached')
    await expect(mark(page)).toBeVisible()
    // The call tracker said the key back; the page shows it masked.
    await expect(part(page, 'API key')).toContainText('fake••••')
    expect(await page.content()).not.toContain('fake-api-key')
    await page.screenshot({
      path: test.info().outputPath('health-failing.png'),
      fullPage: true,
    })

    // The red mark shows from a client's menu too.
    await page.goto(clientHref)
    await waitForTheApp(page)
    await expect(mark(page)).toBeVisible()
    await page.screenshot({
      path: test.info().outputPath('client-menu-failing.png'),
    })
  } finally {
    await request.put(switches, { data: { refuseApiKey: false } })
  }

  // Fixed: every part OK again, the mark gone, and the change logged.
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: /^Health/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Health' })).toBeVisible()
  await waitForTheApp(page)
  await checkNow(page)
  await expect(part(page, 'API key')).toContainText('OK')
  await expect(mark(page)).toHaveCount(0)
  const changes = page.getByRole('table', { name: 'Recent changes' })
  await expect(
    changes.getByRole('row', { name: /API key\s*Failing\s*→?\s*to\s*OK/ }),
  ).toHaveCount(1)
  await expect(
    changes.getByRole('row', { name: /API key\s*OK\s*→?\s*to\s*Failing/ }),
  ).toHaveCount(1)
  await page.screenshot({
    path: test.info().outputPath('health-healed.png'),
    fullPage: true,
  })

  await page.goto(clientHref)
  await waitForTheApp(page)
  await expect(mark(page)).toHaveCount(0)
})

test('the red mark updates on an open agency page', async ({
  page,
  context,
  request,
}) => {
  test.setTimeout(120_000)
  await signInWith(page, firstLink('health-mark@example.test'))
  await page.goto('/clients')
  await waitForTheApp(page)
  await expect(mark(page)).toHaveCount(0)
  const health = await context.newPage()
  await watchTheApp(health)
  await health.goto('/health')
  await waitForTheApp(health)
  try {
    expect(
      (await request.put(switches, { data: { refuseApiKey: true } })).ok(),
    ).toBe(true)
    await checkNow(health)
    await expect(mark(health)).toBeVisible()
    await expect(mark(page)).toBeVisible({ timeout: 15_000 })
    await page.screenshot({
      path: test.info().outputPath('open-page-mark.png'),
    })
  } finally {
    await request.put(switches, { data: { refuseApiKey: false } })
  }
  // Healed in another tab, the open page's mark goes on its own too.
  // Another test may have just sent a badly signed webhook, which the
  // fake's next one makes good.
  await expect(async () => {
    await checkNow(health)
    await expect(mark(health)).toHaveCount(0, { timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  await expect(mark(page)).toHaveCount(0, { timeout: 15_000 })
})
