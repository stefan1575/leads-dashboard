import { expect, test } from '@playwright/test'

import { signInWith, waitForTheApp, watchTheApp } from './sign-in'
import { firstLink } from './where'

test("staff edit a client's details and a number, and see both in its History", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await signInWith(page, firstLink('setup@example.test'))

  // A client of its own, linked to one of the call tracker's companies.
  const client = 'Setup Test Electric'
  await expect(async () => {
    await page.goto('/clients')
    await waitForTheApp(page)
    await page.getByLabel('Add a client').fill(client)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('link', { name: client })).toBeVisible({
      timeout: 5000,
    })
  }).toPass({ timeout: 60_000 })
  const rows = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: /^co_\d+$/ }) })
  await expect(async () => {
    await page.goto('/call-tracker')
    await waitForTheApp(page)
    await expect(rows.first()).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  // The third company: the Clients test takes the first, Leads the second, Activity the last.
  const row = rows.nth(2)
  const company = (await row.getByRole('cell').first().innerText()).trim()
  await page.getByLabel(`Client for ${company}`).selectOption({ label: client })
  await expect(
    page.getByRole('button', { name: `Unlink ${company}` }),
  ).toBeVisible()

  // Its Setup page.
  await page.goto('/clients')
  await page.getByRole('link', { name: client }).click()
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Setup' })
    .click()
  await expect(page.getByRole('heading', { name: 'Setup' })).toBeVisible()
  await waitForTheApp(page)

  // The numbers are the call tracker's, one nobody has called yet among them,
  // and there is no way to add or remove one.
  const numbers = page.getByRole('table', { name: 'Numbers' })
  const numberRows = numbers.getByRole('row').filter({
    has: page.getByRole('button', { name: /^Save / }),
  })
  await expect(numberRows.first()).toBeVisible()
  await expect(numberRows.filter({ hasText: 'None yet' }).first()).toBeVisible()
  const section = page.getByRole('region', { name: 'Numbers' })
  await expect(
    section.getByRole('button', { name: /add|remove|delete/i }),
  ).toHaveCount(0)

  // Edit the business details.
  await page.getByLabel('Trade').fill('Electrical')
  await page.getByLabel('Service area').fill('North Austin and Round Rock')
  await page.getByLabel("Owner's name").fill('Dana Fairbrook')
  await page.getByLabel('Sites').fill('setup-test-electric.test')
  await page.getByRole('button', { name: 'Save details' }).click()
  const history = page.getByRole('table', { name: 'History' })
  const line = (what: string | RegExp) =>
    history.getByRole('row').filter({ hasText: what })
  await expect(line('Trade')).toContainText('Electrical')
  await expect(line('Trade')).toContainText('setup@example.test')
  await expect(line('Trade')).toContainText('(empty)')
  await expect(line(/UTC/).first()).toBeVisible()

  // Edit a number: shown in two places, so it is flagged.
  const first = numberRows.first()
  const number = (await first.getByRole('cell').first().innerText())
    .split('\n')[0]
    ?.trim()
  if (number === undefined) throw new Error('a number in the first row')
  await page
    .getByLabel(`Where ${number} is shown`)
    .fill('Google Ads\nTruck wrap')
  await page.getByLabel(`What ${number} rings`).fill('(512) 555-0100')
  await page.getByRole('button', { name: `Save ${number}` }).click()
  await expect(line(`Where shown of ${number}`)).toContainText(
    'Google Ads, Truck wrap',
  )
  await expect(line(`Rings to of ${number}`)).toContainText('+15125550100')
  await expect(
    numbers.getByRole('row').filter({ hasText: number }),
  ).toContainText('Shown in 2 places')
  await expect(
    page.getByText('1 number is shown in more than one place'),
  ).toBeVisible()
  await expect(line('Client added')).toContainText(client)

  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await page.screenshot({
    path: test.info().outputPath('setup.png'),
    fullPage: true,
  })
  await page.getByRole('heading', { name: 'History' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('history.png') })

  const otherTab = await page.context().newPage()
  await watchTheApp(otherTab)
  await otherTab.goto(page.url())
  await waitForTheApp(otherTab)
  await expect(otherTab.getByLabel('Trade')).toHaveValue('Electrical')
  await page.getByLabel('Trade').fill('Commercial electrical')
  await page.getByRole('button', { name: 'Save details' }).click()
  await expect(
    history.getByRole('cell', { name: 'Commercial electrical', exact: true }),
  ).toBeVisible()
  await otherTab.getByLabel('Service area').fill('Cedar Park')
  await otherTab.getByRole('button', { name: 'Save details' }).click()
  await expect(
    otherTab
      .getByRole('table', { name: 'History' })
      .getByRole('cell', { name: 'Cedar Park', exact: true }),
  ).toBeVisible()
  await otherTab.reload()
  await expect(otherTab.getByLabel('Trade')).toHaveValue(
    'Commercial electrical',
  )

  // A reload after a number's save brings in another tab's details save, and keeps what is typed here.
  await waitForTheApp(otherTab)
  const draft = otherTab.getByLabel('Service area')
  await draft.fill('Leander')
  await page.getByLabel('Trade').fill('Industrial electrical')
  await page.getByRole('button', { name: 'Save details' }).click()
  await expect(
    history.getByRole('cell', { name: 'Industrial electrical', exact: true }),
  ).toBeVisible()
  await otherTab.getByLabel(`Where ${number} is shown`).fill('Workshop sign')
  await otherTab.getByRole('button', { name: `Save ${number}` }).click()
  await expect(
    otherTab
      .getByRole('table', { name: 'History' })
      .getByRole('cell', { name: 'Workshop sign', exact: true }),
  ).toBeVisible()
  await expect(otherTab.getByLabel('Trade')).toHaveValue(
    'Industrial electrical',
  )
  await expect(draft).toHaveValue('Leander')
})
