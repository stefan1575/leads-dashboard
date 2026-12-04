import { expect, test } from '@playwright/test'

import { deliverCall } from './deliver'
import { signInWith, waitForTheApp } from './sign-in'
import { firstLink } from './where'
import type { Locator, Page } from '@playwright/test'

// A browser whose locale and time zone are not the server's.
test.use({ locale: 'de-DE', timezoneId: 'Pacific/Honolulu' })

/** A client's row on the Dashboard. */
const clientRow = (page: Page, name: string): Locator =>
  page
    .getByRole('table', { name: 'Clients' })
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name, exact: true }) })

/** A row's numbers: reached out, never reached, needs follow-up. */
async function rowCounts(row: Locator): Promise<Array<number>> {
  const cells = await row.getByRole('cell').allInnerTexts()
  return cells.slice(1, 4).map(Number)
}

/** The count a tab of Leads shows beside its name. */
async function tabCount(page: Page, name: string): Promise<number> {
  const label = await page
    .getByRole('navigation', { name: 'Lead states' })
    .getByRole('link', { name: new RegExp(`^${name} \\d+$`) })
    .innerText()
  return Number(label.replace(/\D/g, ''))
}

test('staff sign in to the Dashboard and open a client from it', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInWith(page, firstLink('dashboard@example.test'))

  // Signing in lands on the Dashboard.
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await waitForTheApp(page)

  // Two clients: one with calls of its own, one with no company linked.
  const busy = 'Dashboard Test Roofing'
  const empty = 'Dashboard Test Gardens'
  await page.goto('/clients')
  await waitForTheApp(page)
  for (const name of [busy, empty]) {
    await page.getByLabel('Add a client').fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('link', { name })).toBeVisible()
  }
  const day = 24 * 60 * 60 * 1000
  for (const [id, ago] of [
    ['dashboard-call-1', 3 * day],
    ['dashboard-call-2', 2 * day],
  ] as const)
    await deliverCall(page.request, {
      id,
      companyId: 'dashboard-company',
      contactName: 'Caller to the Dashboard test',
      finishedAt: new Date(Date.now() - ago),
    })
  await page.goto('/call-tracker')
  await waitForTheApp(page)
  await page
    .getByLabel('Client for dashboard-company')
    .selectOption({ label: busy })
  await expect(
    page.getByRole('button', { name: 'Unlink dashboard-company' }),
  ).toBeVisible()

  // Back on the Dashboard: a row for each, the empty one with zeros.
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Dashboard' })
    .click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(clientRow(page, empty)).toContainText('No company linked yet')
  expect(await rowCounts(clientRow(page, empty))).toEqual([0, 0, 0])
  await expect(clientRow(page, empty)).toContainText('None yet')
  const counts = await rowCounts(clientRow(page, busy))
  expect(counts).toEqual([1, 1, 0])

  // The time reads the same in the server's page as in the browser's.
  const renderedTime = await clientRow(page, busy).locator('time').innerText()
  const serverDashboard = await page.request.get('/')
  expect(serverDashboard.ok()).toBe(true)
  // Its own row's time: other tests' clients may sort above it.
  const serverRow = (await serverDashboard.text())
    .split(`>${busy}</a>`)[1]
    ?.split('</tr>')[0]
  expect(serverRow?.match(/<time[^>]*>([^<]*)<\/time>/)?.[1]).toBe(renderedTime)

  // The Unassigned line: a count, and a link there.
  const line = page.getByLabel('Unassigned', { exact: true })
  await expect(line).toContainText(/\d+ calls? (and|or) texts?/)
  await page.screenshot({
    path: test.info().outputPath('dashboard.png'),
    fullPage: true,
  })

  // Clicking the row, not its name, opens the client's Leads, with the same numbers.
  await clientRow(page, busy).getByRole('cell').nth(2).click()
  await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: `Switch from ${busy}` }),
  ).toBeVisible()
  expect([
    await tabCount(page, 'All'),
    await tabCount(page, 'Never reached'),
    await tabCount(page, 'Needs follow-up'),
  ]).toEqual(counts)
  await page.screenshot({ path: test.info().outputPath('dashboard-leads.png') })

  // Agency, then the Unassigned line's link.
  await page.getByRole('button', { name: `Switch from ${busy}` }).click()
  await page
    .getByRole('dialog', { name: 'Switch to' })
    .getByRole('link', { name: 'Agency' })
    .click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await page.getByLabel('Unassigned', { exact: true }).getByRole('link').click()
  await expect(page.getByRole('heading', { name: 'Unassigned' })).toBeVisible()
})
