import { expect, test } from '@playwright/test'

import { signInWith, waitForTheApp } from './sign-in'
import { firstLink } from './where'

test("staff add a recipient, switch a Global one off for one client, and see both in its History; a client's domains and jobs system, its key never sent back", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await signInWith(page, firstLink('recipients@example.test'))

  // Two clients of their own.
  const client = 'Recipients Test Plumbing'
  const other = 'Recipients Test Heating'
  for (const name of [client, other])
    await expect(async () => {
      await page.goto('/clients')
      await waitForTheApp(page)
      await page.getByLabel('Add a client').fill(name)
      await page.getByRole('button', { name: 'Add', exact: true }).click()
      await expect(page.getByRole('link', { name })).toBeVisible({
        timeout: 5000,
      })
    }).toPass({ timeout: 60_000 })

  // A Global recipient, on the agency's Global page.
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Global' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Global', exact: true }),
  ).toBeVisible()
  await waitForTheApp(page)
  const newGlobal = page.getByRole('form', { name: 'New Global recipient' })
  await newGlobal.getByLabel('Name').fill('Night desk')
  await newGlobal.getByLabel('Email address').fill('Night.Desk@example.test')
  await newGlobal.getByLabel('Answered calls').uncheck()
  await newGlobal
    .getByRole('button', { name: 'Add new global recipient' })
    .click()
  const globals = page.getByRole('table', { name: 'Global recipients' })
  await expect(globals).toContainText('Email to night.desk@example.test')
  await expect(globals).toContainText('Missed calls, Texts')
  await expect(
    page.getByRole('table', { name: 'History' }).getByRole('row', {
      name: /Recipient added: Night desk/,
    }),
  ).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('global.png'),
    fullPage: true,
  })

  // The client's Setup page.
  const setupOf = async (name: string) => {
    await page.goto('/clients')
    await waitForTheApp(page)
    await page.getByRole('link', { name }).click()
    await page
      .getByRole('navigation', { name: 'Pages' })
      .getByRole('link', { name: 'Setup' })
      .click()
    await expect(page.getByRole('heading', { name: 'Setup' })).toBeVisible()
    await waitForTheApp(page)
  }
  await setupOf(client)
  const recipients = page.getByRole('region', { name: 'Recipients' })
  const fromGlobal = page.getByRole('table', { name: 'From Global' })
  await expect(fromGlobal).toContainText('Night desk from Global')

  // Add a recipient of its own, by text.
  const add = page.getByRole('form', { name: 'New recipient' })
  await add.getByLabel('Name').fill('Dana Fairbrook')
  await add.getByLabel('How').selectOption('Text')
  await add.getByLabel('Phone number').fill('(512) 555-0142')
  await add.getByLabel('Texts').uncheck()
  await add.getByRole('button', { name: 'Add new recipient' }).click()
  const own = page.getByRole('table', { name: 'Recipients' })
  await expect(own).toContainText('Text to +15125550142')
  await expect(own).toContainText('Missed calls, Answered calls')

  // Edit it, switch it off and on: each saved on its own line.
  await page.getByRole('button', { name: 'Edit Dana Fairbrook' }).click()
  const editing = page.getByRole('form', { name: 'Edit Dana Fairbrook' })
  await editing.getByLabel('Name').fill('Dana Fairbrook (owner)')
  await editing.getByRole('button', { name: 'Save' }).click()
  await expect(editing).toHaveCount(0)
  await page
    .getByRole('button', { name: 'Switch off Dana Fairbrook (owner)' })
    .click()
  await expect(
    own.getByRole('row').filter({ hasText: 'Dana Fairbrook (owner)' }),
  ).toContainText('Off')

  // Switch the Global one off for this client alone.
  await page
    .getByRole('button', { name: 'Switch off Night desk for this client' })
    .click()
  await expect(fromGlobal).toContainText('Off for this client')

  // Both are in its History, with who made them.
  const history = page.getByRole('table', { name: 'History' })
  const line = (what: string | RegExp) =>
    history.getByRole('row').filter({ hasText: what })
  await expect(line('Recipient added: Dana Fairbrook')).toContainText(
    'recipients@example.test',
  )
  await expect(line('From Global, on for this client')).toContainText(
    'Night desk (night.desk@example.test)',
  )
  await expect(line('From Global, on for this client')).toContainText('YesNo')
  await recipients.scrollIntoViewIfNeeded()
  await recipients.screenshot({
    path: test.info().outputPath('recipients.png'),
  })

  // A domain, added and edited.
  const newDomain = page.getByRole('form', { name: 'New domain' })
  await newDomain
    .getByLabel('Domain', { exact: true })
    .fill('https://Recipients-Plumbing.test/')
  await newDomain.getByLabel('Who owns it').fill('The client')
  await newDomain.getByLabel('Who controls its DNS').fill('The agency')
  await newDomain.getByLabel('Where its mail is hosted').fill('Its web host')
  await newDomain.getByRole('button', { name: 'Add new domain' }).click()
  const domains = page.getByRole('table', { name: 'Domains' })
  await expect(domains).toContainText('recipients-plumbing.test')
  await page
    .getByRole('button', { name: 'Edit recipients-plumbing.test' })
    .click()
  const domainEdit = page.getByRole('form', {
    name: 'Edit recipients-plumbing.test',
  })
  await domainEdit.getByLabel('Who controls its DNS').fill('The client')
  await domainEdit.getByRole('button', { name: 'Save' }).click()
  await expect(domainEdit).toHaveCount(0)
  await expect(
    line('Who controls its DNS: recipients-plumbing.test'),
  ).toContainText('The agencyThe client')
  // A second, then removed.
  await newDomain
    .getByLabel('Domain', { exact: true })
    .fill('old-plumbing.test')
  await newDomain.getByLabel('Role').selectOption('Redirect')
  await newDomain.getByRole('button', { name: 'Add new domain' }).click()
  await expect(domains).toContainText('old-plumbing.test')
  await page.getByRole('button', { name: 'Remove old-plumbing.test' }).click()
  await expect(domains).not.toContainText('old-plumbing.test')
  await expect(line('Domain removed: old-plumbing.test')).toBeVisible()
  const domainSection = page.getByRole('region', { name: 'Domains' })
  await domainSection.scrollIntoViewIfNeeded()
  await domainSection.screenshot({
    path: test.info().outputPath('domains.png'),
  })

  // Its jobs system, and a key set then replaced: never shown again.
  await page.getByRole('button', { name: 'Edit jobs system' }).click()
  const jobsForm = page.getByRole('form', { name: 'Jobs system', exact: true })
  await jobsForm.getByLabel('System', { exact: true }).fill('FieldDesk')
  await jobsForm
    .getByLabel('How its jobs can be read')
    .selectOption('With an API key')
  await page.getByRole('button', { name: 'Save jobs system' }).click()
  await expect(jobsForm).toHaveCount(0)
  const jobs = page.getByRole('region', { name: 'Jobs system', exact: true })
  await expect(jobs).toContainText('FieldDesk')
  await expect(jobs).toContainText('With an API key')
  const firstKey = 'e2e-first-jobs-key-0123'
  const secondKey = 'e2e-second-jobs-key-4567'
  await jobs.getByLabel('Key', { exact: true }).fill(firstKey)
  await jobs.getByRole('button', { name: 'Set key' }).click()
  await expect(jobs).toContainText('A key was set')
  await jobs.getByLabel('New key').fill(secondKey)
  await jobs.getByRole('button', { name: 'Replace key' }).click()
  await expect(line(/Jobs system's key.*A key \(not shown\)/)).toBeVisible()
  await expect(jobs.getByLabel('New key')).toHaveValue('')
  await jobs.scrollIntoViewIfNeeded()
  await jobs.screenshot({ path: test.info().outputPath('jobs.png') })

  // The page's data, as the server sends it and as the browser holds it, has no key.
  for (const key of [firstKey, secondKey]) {
    const served = await page.request.get(page.url())
    expect(await served.text()).not.toContain(key)
    expect(await page.content()).not.toContain(key)
  }
  await page.reload()
  await waitForTheApp(page)
  expect(await page.content()).not.toContain(secondKey)

  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await page.screenshot({
    path: test.info().outputPath('setup.png'),
    fullPage: true,
  })

  // The other client still gets the Global recipient.
  await setupOf(other)
  await expect(
    page.getByRole('table', { name: 'From Global' }).getByRole('row', {
      name: /Night desk/,
    }),
  ).toContainText('On')
  await expect(
    page.getByRole('table', { name: 'History' }).getByRole('row', {
      name: /From Global/,
    }),
  ).toHaveCount(0)
})
