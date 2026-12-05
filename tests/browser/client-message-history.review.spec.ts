import { expect, test } from '@playwright/test'
import { sessionCookie } from '../../src/server/guard.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { findConnection, take } from '../../src/server/intake/deliveries.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'

test('staff can reach older messages in Unassigned and on the client after linking', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL')
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const connection = await findConnection(agency.admin, agency.connectionId)
  if (!connection) throw new Error('no connection')
  const companyId = 'maple-print'
  const oldest = 'Oldest Maple Print inquiry'
  const texts = Array.from({ length: 201 }, (_, index) => ({
    id: `maple-${String(index)}`,
    companyId,
    trackingNumber: '+12025550100',
    customerNumber: '+12025550101',
    customerName: 'Jamie Example',
    direction: 'inbound',
    body: index === 0 ? oldest : `Maple Print inquiry ${String(index)}`,
    sentAt: new Date(Date.UTC(2026, 11, 4, 12, index)).toISOString(),
  }))
  const delivery = await take(agency.admin, {
    connection,
    receivedAt: new Date('2026-12-04T17:00:00Z'),
    channel: 'api',
    kind: 'texts',
    about: null,
    request: '/v1/texts',
    status: 200,
    contentType: 'application/json',
    signature: null,
    body: new TextEncoder().encode(JSON.stringify({ texts })),
    refusedBecause: null,
  })
  expect(delivery.accepted).toBe(true)

  const { data } = await staff.db.auth.getSession()
  if (!data.session) throw new Error('no session')
  await page
    .context()
    .addCookies([
      { name: sessionCookie, value: data.session.access_token, url: baseURL },
    ])

  const checkOldest = async (path: string) => {
    await page.goto(path)
    await expect(
      page.getByText('Maple Print inquiry 200', { exact: true }),
    ).toBeVisible()
    const row = page.getByText(oldest, { exact: true })
    for (let step = 0; step < 201 && !(await row.isVisible()); step++) {
      const label = /next|load more|show more|older/i
      const more = page
        .getByRole('button', { name: label })
        .or(page.getByRole('link', { name: label }))
        .first()
      if (!(await more.isVisible()) || !(await more.isEnabled())) break
      const previousRows = await page.getByRole('row').allTextContents()
      await more.click()
      await expect
        .poll(() => page.getByRole('row').allTextContents())
        .not.toEqual(previousRows)
    }
    await expect
      .soft(row, `oldest retained text is reachable at ${path}`)
      .toBeVisible({ timeout: 1500 })
  }

  await checkOldest('/unassigned')
  const client = await addClient(staff.db, agency.id, 'Maple Print')
  await linkCompany(
    staff.db,
    agency.id,
    { connectionId: agency.connectionId, companyId },
    client.id,
  )
  await checkOldest(`/clients/${client.id}`)
})
