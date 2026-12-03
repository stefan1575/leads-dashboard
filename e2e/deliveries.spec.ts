import { expect, test } from '@playwright/test'

import { signInWith, waitForTheApp } from './sign-in'
import { firstLink } from './where'
import type { Page } from '@playwright/test'

test('the Deliveries page lists made-up calls and texts as they come in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await signInWith(page, firstLink('deliveries@example.test'))
  await page.goto('/deliveries')
  await expect(page.getByRole('heading', { name: 'Deliveries' })).toBeVisible()

  // The first read of the call tracker and its webhooks arrive within a minute.
  // Other tests deliver hundreds of webhooks, so the first read can be pages
  // down: staff reach it through Older.
  const table = page.getByRole('table')
  await expect(async () => {
    await page.goto('/deliveries')
    await waitForTheApp(page)
    await expect(
      table.getByRole('cell', { name: 'Webhook' }).first(),
    ).toBeVisible({ timeout: 1000 })
    await olderUntil(page, 'GET /v1/calls')
    await olderUntil(page, 'GET /v1/texts')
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

/** Follows Older from the page shown until a delivery whose request has this text is listed. */
async function olderUntil(page: Page, request: string): Promise<void> {
  const listed = page.getByRole('table').getByText(request).first()
  const older = page
    .getByRole('navigation', { name: 'Pages of deliveries' })
    .first()
    .getByRole('link', { name: 'Older', exact: true })
  while (!(await listed.isVisible())) {
    await expect(older, `${request} is on no page`).toBeVisible({
      timeout: 1000,
    })
    const shown = page.url()
    await older.click()
    await page.waitForURL((url) => url.href !== shown)
    await page.waitForLoadState('networkidle')
  }
}
