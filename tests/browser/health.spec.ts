import { expect, test } from '@playwright/test'
import { setBreaks } from '../../src/fakes/call-tracker/control.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { checkConnection } from '../../src/server/intake/health.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')

test('staff break a part with a switch, see the red mark and its row, fix it, and see the change logged', async ({
  page,
  baseURL,
}, testInfo) => {
  if (!baseURL) throw new Error('no baseURL')
  const cleanups: (() => Promise<void>)[] = []
  try {
    const agency = await newAgency(
      (cleanup) => {
        cleanups.push(cleanup)
      },
      { now },
    )
    // The first check copies the made-up history's recordings, so Check now on the page has none left to copy.
    await checkConnection(agency.admin, agency.connectionId, now)
    const staff = await newStaff(agency.id)
    const [company] = await agency.account.companies()
    if (!company) throw new Error('the account has no companies')
    const client = await addClient(staff.db, now, 'Briarwood Roofing')
    await linkCompany(
      staff.db,
      agency.id,
      { connectionId: agency.connectionId, companyId: company.id },
      client.id,
    )

    const { data } = await staff.db.auth.getSession()
    if (!data.session) throw new Error('the staff member is not signed in')
    await page
      .context()
      .addCookies([
        { name: sessionCookie, value: data.session.access_token, url: baseURL },
      ])

    const agencyMenu = page.getByRole('navigation', { name: 'Agency' })
    const clientMenu = page.getByRole('navigation', {
      name: 'Briarwood Roofing',
    })
    const mark = (menu: typeof agencyMenu) =>
      menu
        .getByRole('link', { name: /^Health/ })
        .getByRole('img', { name: 'Something is failing' })
    const parts = page.getByRole('table', { name: 'Parts' })
    const row = (name: string) =>
      parts
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name }) })

    await page.goto('/')
    await agencyMenu.getByRole('link', { name: /^Health/ }).click()
    await expect(
      page.getByRole('heading', { name: 'Health', level: 1 }),
    ).toBeVisible()
    await expect(parts.getByText('OK', { exact: true })).toHaveCount(7)
    await expect(mark(agencyMenu)).toHaveCount(0)
    await page.screenshot({
      path: testInfo.outputPath('health-ok.png'),
      fullPage: true,
    })

    await setBreaks(agency.account.fake, agency.account.apiKey, {
      refuseKey: true,
    })
    await page.getByRole('button', { name: 'Check now' }).click()
    await expect(row('API key')).toContainText('Failing')
    await expect(row('API key')).toContainText('answered 401')
    await expect(row('Rate limit')).toContainText('Not reached')
    await expect(row('Scheduled read')).toContainText('Not reached')
    await expect(row('Reaching the call tracker')).toContainText('OK')
    await expect(mark(agencyMenu)).toBeVisible()
    const shown = await page.locator('body').innerText()
    expect(shown).not.toContain(agency.account.apiKey)
    expect(shown).not.toContain(agency.account.webhookSecret)
    await page.screenshot({
      path: testInfo.outputPath('health-failing.png'),
      fullPage: true,
    })

    await page.goto(`/clients/${client.id}`)
    await expect(mark(clientMenu)).toBeVisible()

    await setBreaks(agency.account.fake, agency.account.apiKey, {
      refuseKey: false,
    })
    await clientMenu.getByRole('link', { name: /^Health/ }).click()
    await page.getByRole('button', { name: 'Check now' }).click()
    await expect(row('API key')).toContainText('OK')
    await expect(mark(agencyMenu)).toHaveCount(0)
    const changes = page
      .getByRole('table', { name: 'Recent changes' })
      .getByRole('row')
      .filter({ hasText: 'API key' })
    await expect(changes.filter({ hasText: 'OK → Failing' })).toHaveCount(1)
    await expect(changes.filter({ hasText: 'Failing → OK' })).toHaveCount(1)
    // Newest first: the fix is above the failure.
    await expect(changes.first()).toContainText('Failing → OK')

    await page.goto(`/clients/${client.id}`)
    await expect(
      clientMenu.getByRole('link', { name: /^Health/ }),
    ).toBeVisible()
    await expect(mark(clientMenu)).toHaveCount(0)
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})
