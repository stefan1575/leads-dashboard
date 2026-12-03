import { expect, test } from '@playwright/test'

import { signInWith } from './sign-in'
import { firstLink } from './where'

test('the Deliveries page lists made-up calls and texts as they come in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await signInWith(page, firstLink('deliveries@example.test'))
  await page.goto('/deliveries')
  await expect(page.getByRole('heading', { name: 'Deliveries' })).toBeVisible()

  // The first read of the call tracker and its webhooks arrive within a minute.
  const table = page.getByRole('table')
  await expect(async () => {
    await page.reload()
    await expect(table.getByText('GET /v1/calls').first()).toBeVisible({
      timeout: 1000,
    })
    await expect(table.getByText('GET /v1/texts').first()).toBeVisible({
      timeout: 1000,
    })
    await expect(
      table.getByRole('cell', { name: 'Webhook' }).first(),
    ).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })

  await expect(table.getByText('call', { exact: true }).first()).toBeVisible()
  await expect(table.getByText('text', { exact: true }).first()).toBeVisible()
  await expect(
    table.getByText('recording', { exact: true }).first(),
  ).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('deliveries.png') })

  // Further down, the pages of calls and texts the API answered with.
  await table
    .getByRole('row')
    .filter({ hasText: 'GET /v1/calls' })
    .first()
    .scrollIntoViewIfNeeded()
  await page.screenshot({
    path: test.info().outputPath('calls-and-texts.png'),
  })
})
