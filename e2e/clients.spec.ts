import { expect, test } from '@playwright/test'

import { deliverCall } from './deliver'
import { signInWith, waitForTheApp } from './sign-in'
import { firstLink } from './where'

test('staff add a client, link a call tracker company to it, and switch to it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInWith(page, firstLink('clients@example.test'))

  // The call tracker's companies arrive with its first read.
  await expect(async () => {
    await page.goto('/unassigned')
    await expect(
      page.getByRole('list', { name: 'Companies with no client' }),
    ).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })

  // Add a client.
  const name = 'Harborview Home Services'
  await expect(async () => {
    await page.goto('/clients')
    await waitForTheApp(page)
    await page.getByLabel('Add a client').fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('link', { name })).toBeVisible({
      timeout: 5000,
    })
  }).toPass({ timeout: 60_000 })

  // Rename it, and add another to mark inactive.
  await page.getByRole('button', { name: `Rename ${name}` }).click()
  await page.getByLabel(`New name for ${name}`).fill(`${name} Co`)
  await page.getByRole('button', { name: 'Save' }).click()
  const client = `${name} Co`
  await expect(page.getByRole('link', { name: client })).toBeVisible()
  await page.getByLabel('Add a client').fill('Old Orchard Fencing')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page
    .getByRole('button', { name: 'Deactivate Old Orchard Fencing' })
    .click()
  await expect(
    page.getByRole('row').filter({ hasText: 'Old Orchard Fencing' }),
  ).toContainText('Inactive')
  await page.screenshot({ path: test.info().outputPath('clients.png') })

  // Link the first company the call tracker lists to it; the Leads and
  // Activity tests take others, so none of them unlinks another's.
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Call tracker' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Call tracker' }),
  ).toBeVisible()
  const first = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: /^co_\d+$/ }) })
    .first()
  const company = (await first.getByRole('cell').first().innerText()).trim()
  const companyId = (await first.getByRole('cell').nth(1).innerText()).trim()

  // Calls of its own: two in the period client pages show, one before it,
  // and one to a company linked to no client.
  const day = 24 * 60 * 60 * 1000
  const calls = {
    linked: 'Caller to the linked company',
    older: 'Caller outside the 30-day window',
    elsewhere: 'Caller to a company with no client',
  }
  await deliverCall(page.request, {
    id: 'clients-linked',
    companyId,
    contactName: calls.linked,
    finishedAt: new Date(Date.now() - 29 * day),
  })
  await deliverCall(page.request, {
    id: 'clients-older',
    companyId,
    contactName: calls.older,
    finishedAt: new Date(Date.now() - 31 * day),
  })
  await deliverCall(page.request, {
    id: 'clients-elsewhere',
    companyId: 'company-with-no-client',
    contactName: calls.elsewhere,
    finishedAt: new Date(Date.now() - 29 * day),
  })
  const unassigned = page
    .getByRole('list', { name: 'Companies with no client' })
    .getByRole('listitem')
    .filter({ hasText: company })

  await page.getByLabel(`Client for ${company}`).selectOption({ label: client })
  await expect(page.getByLabel(`Client for ${company}`)).toHaveValue(/\d+/)
  await expect(
    page.getByRole('button', { name: `Unlink ${company}` }),
  ).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('call-tracker.png') })

  // Unassigned no longer lists that company's calls and texts.
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Unassigned' })
    .click()
  await expect(page.getByRole('heading', { name: 'Unassigned' })).toBeVisible()
  await expect(unassigned).toHaveCount(0)
  await expect(
    page.getByRole('cell', { name: company, exact: true }),
  ).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('unassigned.png') })

  // The switcher: Agency, the client with a company, then inactive ones; typing finds one.
  await page.getByRole('button', { name: 'Switch from Agency' }).click()
  const switcher = page.getByRole('dialog', { name: 'Switch to' })
  await expect(switcher.getByRole('link', { name: 'Agency' })).toBeVisible()
  await expect(
    switcher.getByRole('region', { name: 'Clients', exact: true }),
  ).toContainText(client)
  await expect(
    switcher.getByRole('region', { name: 'Inactive clients' }),
  ).toContainText('Old Orchard Fencing')
  await page.screenshot({ path: test.info().outputPath('switcher.png') })
  await switcher.getByLabel('Find a client').fill('harbor')
  await expect(switcher.getByRole('link')).toHaveCount(1)
  await page.screenshot({
    path: test.info().outputPath('switcher-found.png'),
  })
  await switcher.getByLabel('Find a client').press('Enter')

  // The client opens on its Leads; its Overview lists its own calls and texts, from the linked company.
  await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: `Switch from ${client}` }),
  ).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Overview' })
    .click()
  await expect(page.getByRole('heading', { name: client })).toBeVisible()
  await expect(page.getByText(`come from ${company}`)).toBeVisible()
  await expect(page.getByRole('table').getByRole('row').nth(1)).toBeVisible()
  await expect(page.getByText(calls.linked, { exact: true })).toBeVisible()
  await expect(page.getByText(calls.older, { exact: true })).toHaveCount(0)
  await expect(page.getByText(calls.elsewhere, { exact: true })).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('client.png') })

  // Unlinked, its calls and texts are back in Unassigned.
  await page.goto('/call-tracker')
  await waitForTheApp(page)
  await page.getByRole('button', { name: `Unlink ${company}` }).click()
  await expect(page.getByLabel(`Client for ${company}`)).toHaveValue('')
  await page.goto('/unassigned')
  await expect(unassigned).toHaveCount(1)
})
