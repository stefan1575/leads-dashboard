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
    has: page.getByRole('button', { name: /^Edit \+/ }),
  })
  await expect(numberRows.first()).toBeVisible()
  await expect(numberRows.filter({ hasText: 'None yet' }).first()).toBeVisible()
  const section = page.getByRole('region', { name: 'Numbers' })
  await expect(
    section.getByRole('button', { name: /add|remove|delete/i }),
  ).toHaveCount(0)

  // Edit the business details, each on its own.
  const details = page.getByRole('region', { name: 'Business details' })
  const edit = async (label: string, typed: string) => {
    await page.getByRole('button', { name: `Edit ${label}` }).click()
    await page.getByLabel(label, { exact: true }).fill(typed)
    await page.getByRole('button', { name: `Save ${label}` }).click()
    await expect(page.getByLabel(label, { exact: true })).toHaveCount(0)
  }
  await edit('Trade', 'Electrical')
  await edit("Owner's name", 'Dana Fairbrook')
  await edit('Sites', 'setup-test-electric.test\nsetup-test-electric.example')
  await expect(details).toContainText('Electrical')
  await expect(details).toContainText('Dana Fairbrook')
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
  await page.getByRole('button', { name: `Edit ${number}` }).click()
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

  // Another tab starts editing Trade and Service area; this one then saves Trade.
  const other = await page.context().newPage()
  await watchTheApp(other)
  await other.goto(page.url())
  await waitForTheApp(other)
  await other.getByRole('button', { name: 'Edit Trade' }).click()
  await other.getByLabel('Trade', { exact: true }).fill('Plumbing')
  await other.getByRole('button', { name: 'Edit Service area' }).click()
  const draft = other.getByLabel('Service area', { exact: true })
  await draft.fill('Leander')
  await edit('Trade', 'Commercial electrical')

  // A number saved there brings in what this tab saved, and keeps both drafts.
  await other.getByRole('button', { name: `Edit ${number}` }).click()
  await other.getByLabel(`What ${number} rings`).fill('(512) 555-0199')
  await other.getByRole('button', { name: `Save ${number}` }).click()
  const otherHistory = other.getByRole('table', { name: 'History' })
  await expect(
    otherHistory.getByRole('cell', {
      name: 'Commercial electrical',
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    otherHistory.getByRole('cell', { name: '+15125550199', exact: true }),
  ).toBeVisible()
  await expect(draft).toHaveValue('Leander')
  await expect(other.getByLabel('Trade', { exact: true })).toHaveValue(
    'Plumbing',
  )
  await expect(
    other.getByText(
      'Someone else has saved it as “Commercial electrical” since you started editing.',
    ),
  ).toBeVisible()

  // Its Trade save is refused rather than undo this tab's, and says why.
  await other.getByRole('button', { name: 'Save Trade' }).click()
  await expect(
    other.getByRole('alert').filter({ hasText: 'Not saved' }),
  ).toContainText('someone else changed Trade to “Commercial electrical”')
  await expect(
    otherHistory.getByRole('cell', { name: 'Plumbing', exact: true }),
  ).toHaveCount(0)
  await other.reload()
  await waitForTheApp(other)
  await expect(
    other.getByRole('region', { name: 'Business details' }),
  ).toContainText('Commercial electrical')

  // Another tab changes both of a number's parts while this one edits only
  // Where shown: after the refusal, its retry keeps the other tab's Rings to.
  const where = `Where ${number} is shown`
  const rings = `What ${number} rings`
  const editNumber = `Edit ${number}`
  const saveNumber = `Save ${number}`
  await other.getByRole('button', { name: editNumber }).click()
  await other.getByLabel(where).fill('Yard sign')
  // Rings to only reformatted: the save reads it as left alone.
  await other.getByLabel(rings).fill('(512) 555-0199')
  await page.reload()
  await waitForTheApp(page)
  await page.getByRole('button', { name: editNumber }).click()
  await page.getByLabel(where).fill('Billboard')
  await page.getByLabel(rings).fill('(512) 555-0177')
  await page.getByRole('button', { name: saveNumber }).click()
  await expect(page.getByLabel(where)).toHaveCount(0)

  await other.getByRole('button', { name: saveNumber }).click()
  await expect(
    other.getByRole('alert').filter({ hasText: 'Not saved' }),
  ).toContainText('changed Where shown')
  await expect(other.getByLabel(where)).toHaveValue('Yard sign')
  await expect(other.getByLabel(rings)).toHaveValue('+15125550177')
  await other.screenshot({
    path: test.info().outputPath('number-conflict.png'),
    fullPage: true,
  })
  await other.getByRole('button', { name: saveNumber }).click()
  await expect(other.getByLabel(where)).toHaveCount(0)
  const savedRow = other
    .getByRole('table', { name: 'Numbers' })
    .getByRole('row')
    .filter({ hasText: number })
  await expect(savedRow).toContainText('Yard sign')
  await expect(savedRow).toContainText('+15125550177')
  await other.screenshot({
    path: test.info().outputPath('number-retried.png'),
    fullPage: true,
  })
})
