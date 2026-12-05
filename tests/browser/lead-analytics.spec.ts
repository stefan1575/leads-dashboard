import { systemClock } from '../../src/lib/clock.ts'
import { expect, test } from '@playwright/test'
import { leadStateNames, leadStates } from '../../src/domain/lead.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

// The app counts its period back from the clock, so the test's data is made up to the clock too.
const now = systemClock.now()

test('the four numbers at the top of a client’s Leads equal its tabs, its new count the Leads marked New, and its Sources add up', async ({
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
    await readConnection(agency.admin, agency.connectionId, now)
    const staff = await newStaff(agency.id)
    const [company] = await agency.account.companies()
    if (!company) throw new Error('the account has no companies')
    const client = await addClient(staff.db, agency.id, company.name)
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

    await page.goto(`/clients/${client.id}`)
    const analytics = page.getByRole('region', { name: 'Analytics' })
    await expect(analytics).toBeVisible()
    const figure = async (label: string): Promise<number> =>
      Number(
        await analytics
          .getByRole('group', { name: label, exact: true })
          .locator('[data-figure]')
          .textContent(),
      )
    const tabs = page.getByRole('navigation', { name: 'Lead states' })
    const tab = async (label: string): Promise<number> =>
      Number(
        await tabs
          .getByRole('link', { name: new RegExp(`^${label} [0-9]+$`) })
          .locator('span')
          .textContent(),
      )

    const all = await tab('All')
    expect(all).toBeGreaterThan(0)
    expect(await figure('Reached out')).toBe(all)
    for (const state of leadStates)
      expect(await figure(leadStateNames[state])).toBe(
        await tab(leadStateNames[state]),
      )

    const rows = page
      .getByRole('table', { name: 'Leads', exact: true })
      .locator('tbody tr')
    await expect(rows).toHaveCount(all)
    const marked = await rows
      .filter({ has: page.getByText('New', { exact: true }) })
      .count()
    expect(marked).toBeGreaterThan(0)
    await expect(
      analytics
        .getByRole('group', { name: 'Reached out', exact: true })
        .getByText(`${String(marked)} new`, { exact: true }),
    ).toBeVisible()

    await expect(
      analytics
        .getByRole('list', {
          name: 'People who reached out each week',
        })
        .getByRole('listitem'),
    ).toHaveCount(26)

    const sources = analytics
      .getByRole('table', { name: 'People by Source' })
      .locator('tbody tr')
    let people = 0
    let neverReached = 0
    for (const row of await sources.all()) {
      people += Number(await row.locator('td').nth(1).textContent())
      neverReached += Number(await row.locator('td').nth(2).textContent())
    }
    expect(people).toBe(all)
    expect(neverReached).toBe(await tab('Never reached'))

    await analytics.screenshot({
      path: testInfo.outputPath('lead-analytics.png'),
    })
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})
