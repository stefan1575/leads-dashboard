import { expect, test } from '@playwright/test'

import { deliverCall } from './deliver'
import { signInWith, waitForTheApp } from './sign-in'
import { firstLink } from './where'

test('staff page through Unassigned to an older call after 201 newer ones', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const start = Date.now() - 60_000
  for (let i = 0; i < 201; i += 1)
    await deliverCall(request, {
      id: `paging-call-${String(i)}`,
      companyId: 'paging-company',
      contactName: i === 0 ? 'Oldest paging caller' : 'Another paging caller',
      finishedAt: new Date(start + i),
    })

  await page.setViewportSize({ width: 1440, height: 900 })
  await signInWith(page, firstLink('unassigned@example.test'))
  await page.goto('/unassigned')
  await waitForTheApp(page)
  await expect(
    page.getByRole('listitem').filter({ hasText: 'paging-company' }),
  ).toContainText('201 calls')
  await expect(page.getByText('Oldest paging caller')).toHaveCount(0)
  await page
    .getByRole('navigation', { name: 'Pages of calls and texts' })
    .getByRole('link', { name: 'Next', exact: true })
    .click()
  await expect(page).toHaveURL(/page=2/)
  await expect(
    page.getByText('Oldest paging caller', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText(/^Calls and texts 201 to /)).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('unassigned-page-2.png'),
  })
  await page
    .getByRole('navigation', { name: 'Pages of calls and texts' })
    .getByRole('link', { name: 'Newer', exact: true })
    .click()
  await expect(page.getByText('Oldest paging caller')).toHaveCount(0)
})
