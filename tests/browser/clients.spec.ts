import { expect, test } from '@playwright/test'
import { sessionCookie } from '../../src/server/guard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')

test('staff add a client, link a call tracker company to it, and switch to the client, whose calls and texts leave Unassigned', async ({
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
      { app: baseURL, now },
    )
    await readConnection(agency.admin, agency.connectionId, now)
    const staff = await newStaff(agency.id)
    const [company, other] = await agency.account.companies()
    if (!company || !other) throw new Error('the account has too few companies')
    const callsAndTexts = [
      ...(await agency.account.calls()),
      ...(await agency.account.texts()),
    ]
    const ofCompany = callsAndTexts.filter(
      (item) => item.companyId === company.id,
    ).length

    const { data } = await staff.db.auth.getSession()
    if (!data.session) throw new Error('the staff member is not signed in')
    await page
      .context()
      .addCookies([
        { name: sessionCookie, value: data.session.access_token, url: baseURL },
      ])

    await page.goto('/unassigned')
    await expect(
      page.getByRole('heading', { name: 'Unassigned' }),
    ).toBeVisible()
    await expect(page.getByRole('main')).toContainText(
      `${String(callsAndTexts.length)} calls and texts belong to no client yet`,
    )
    await expect(
      page.getByRole('row').filter({ hasText: company.name }).first(),
    ).toBeVisible()

    await page.getByRole('link', { name: 'Clients' }).click()
    await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible()
    const name = page.getByRole('textbox', { name: 'New client’s name' })
    await name.fill(company.name)
    await page.getByRole('button', { name: 'Add client' }).click()
    await expect(page.getByRole('row', { name: company.name })).toContainText(
      'None linked',
    )
    // A name outside the fake's business words, so a search for the company finds only the company.
    await name.fill('Wrenwood Mailers')
    await page.getByRole('button', { name: 'Add client' }).click()
    const wrenwood = page.getByRole('row', { name: 'Wrenwood Mailers' })
    await wrenwood.getByRole('button', { name: 'Rename' }).click()
    await wrenwood
      .getByRole('textbox', { name: 'New name for Wrenwood Mailers' })
      .fill('Wrenwood Print Shop')
    await page.getByRole('button', { name: 'Save' }).click()
    const printShop = page.getByRole('row', { name: 'Wrenwood Print Shop' })
    await printShop.getByRole('button', { name: 'Mark inactive' }).click()
    await expect(printShop).toContainText('Inactive')

    await page.getByRole('link', { name: 'Call tracker' }).click()
    await expect(
      page.getByRole('heading', { name: 'Call tracker' }),
    ).toBeVisible()
    const select = page.getByRole('combobox', {
      name: `Client for ${company.name}`,
    })
    await expect(select).toBeEnabled()
    await select.selectOption({ label: company.name })
    await expect(select).toBeEnabled()
    await expect(select).toHaveValue(/.+/)
    await page.screenshot({
      path: testInfo.outputPath('call-tracker.png'),
      fullPage: true,
    })

    await page.getByRole('link', { name: 'Clients' }).click()
    await expect(page.getByRole('row', { name: company.name })).toContainText(
      company.name,
    )
    await expect(
      page.getByRole('row', { name: company.name }),
    ).not.toContainText('None linked')
    await page.screenshot({
      path: testInfo.outputPath('clients.png'),
      fullPage: true,
    })

    await page.getByRole('link', { name: 'Unassigned' }).click()
    await expect(page.getByRole('main')).toContainText(
      `${String(callsAndTexts.length - ofCompany)} calls and texts belong to no client yet`,
    )
    await expect(
      page.getByRole('row').filter({ hasText: company.name }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('row').filter({ hasText: other.name }).first(),
    ).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('unassigned.png'),
      fullPage: true,
    })

    await page.getByRole('button', { name: 'Showing Agency' }).click()
    const switcher = page.getByRole('dialog', { name: 'Switch client' })
    await expect(
      switcher.getByRole('group', { name: 'Clients' }).getByRole('link'),
    ).toHaveText([company.name])
    await expect(
      switcher.getByRole('group', { name: 'Inactive' }).getByRole('link'),
    ).toHaveText(['Wrenwood Print Shop'])
    await page.screenshot({ path: testInfo.outputPath('switcher.png') })
    await switcher
      .getByRole('searchbox', { name: 'Find a client' })
      .fill(company.name.slice(0, 4).toLowerCase())
    await expect(switcher.getByRole('link')).toHaveText([company.name])
    await switcher.getByRole('link', { name: company.name }).click()

    // A client opens on its Leads; its Overview is a page of its own.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Leads' }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: `Showing ${company.name}` }),
    ).toBeVisible()
    await page
      .getByRole('navigation', { name: company.name })
      .getByRole('link', { name: 'Overview' })
      .click()
    await expect(
      page.getByRole('heading', { level: 1, name: company.name }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Unassigned' })).toHaveCount(0)
    await expect(page.getByRole('main')).toContainText(
      `${String(ofCompany)} calls and texts`,
    )
    await page.screenshot({
      path: testInfo.outputPath('client.png'),
      fullPage: true,
    })

    await page.getByRole('button', { name: `Showing ${company.name}` }).click()
    await page
      .getByRole('dialog', { name: 'Switch client' })
      .getByRole('link', { name: 'Agency' })
      .click()
    await expect(
      page.getByRole('link', { name: 'Unassigned', exact: true }),
    ).toBeVisible()
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})
