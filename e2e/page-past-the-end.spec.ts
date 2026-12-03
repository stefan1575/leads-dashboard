import { expect, test } from '@playwright/test'

import { deliverCall } from './deliver'
import { signInWith, waitForTheApp } from './sign-in'
import { firstLink } from './where'

// A list can shrink after its page link is made, as when a company is linked
// to a client and its calls leave Unassigned. That page then holds nothing,
// and Newer leads back to the last page that has calls.
test('a page of Unassigned past its end links back to the calls that remain', async ({
  page,
  request,
}) => {
  await deliverCall(request, {
    id: 'past-the-end-call',
    companyId: 'past-the-end-company',
    contactName: 'Caller still unassigned',
    finishedAt: new Date(Date.now() - 60_000),
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await signInWith(page, firstLink('past-the-end@example.test'))
  await page.goto('/unassigned?page=50')
  await waitForTheApp(page)
  await expect(page.getByText('No calls or texts.')).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('page-past-the-end.png'),
  })
  await page
    .getByRole('navigation', { name: 'Pages of calls and texts' })
    .getByRole('link', { name: 'Newer', exact: true })
    .click()
  await expect(page).not.toHaveURL(/page=50/)
  await expect(
    page.getByText('Caller still unassigned', { exact: true }),
  ).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('page-past-the-end-newer.png'),
  })
})
