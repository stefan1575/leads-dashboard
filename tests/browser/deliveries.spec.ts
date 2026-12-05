import { expect, test } from '@playwright/test'
import { addCall } from '../../src/fakes/call-tracker/control.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')

test('after a read and a webhook, the Deliveries page lists made-up calls and texts, newest first, to the agency’s staff only', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  if (!baseURL) throw new Error('no baseURL')
  const cleanups: (() => Promise<void>)[] = []
  try {
    const agency = await newAgency(
      (cleanup) => {
        cleanups.push(cleanup)
      },
      { app: baseURL, now },
    )
    const staff = await newStaff(agency.id)
    await readConnection(agency.admin, agency.connectionId, now)
    const [number] = await agency.account.numbers()
    if (!number) throw new Error('the account has no numbers')
    const added = await addCall(agency.account.fake, agency.account.apiKey, {
      trackingNumber: number.number,
      customerNumber: '+13035550188',
      customerName: 'Morgan Testfield',
      direction: 'inbound',
      status: 'missed',
      startedAt: now.toISOString(),
    })
    expect(added.webhook).toEqual({ sent: true, status: 200 })

    const signedOut = await browser.newPage()
    await signedOut.goto('/deliveries')
    await expect(
      signedOut.getByRole('heading', { name: 'Sign in' }),
    ).toBeVisible()
    await expect(signedOut.getByRole('table')).toHaveCount(0)
    await signedOut.close()

    const { data } = await staff.db.auth.getSession()
    if (!data.session) throw new Error('the staff member is not signed in')
    await page
      .context()
      .addCookies([
        { name: sessionCookie, value: data.session.access_token, url: baseURL },
      ])
    await page.goto('/deliveries')
    await expect(
      page.getByRole('heading', { name: 'Deliveries' }),
    ).toBeVisible()
    const rows = page.getByRole('row')
    const calls = await agency.account.calls()
    const texts = await agency.account.texts()
    await expect(rows.nth(1)).toContainText('Webhook')
    await expect(rows.nth(1)).toContainText('1 finished call')
    await expect(
      rows.filter({ hasText: `${String(calls.length - 1)} calls` }),
    ).toHaveCount(1)
    await expect(
      rows.filter({ hasText: `${String(texts.length)} texts` }),
    ).toHaveCount(1)
    await expect(rows.filter({ hasText: 'companies' })).toHaveCount(1)
    await expect(
      rows.filter({ hasText: 'Recording of ca_' }).first(),
    ).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('deliveries.png'),
      fullPage: true,
    })
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})
