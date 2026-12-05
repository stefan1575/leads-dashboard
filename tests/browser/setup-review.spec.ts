import { expect, test } from '@playwright/test'
import { addNumber } from '../../src/fakes/call-tracker/control.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import {
  newAgency,
  newAgencyWithoutFake,
  newStaff,
} from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')

test('staff edit a client’s details and a number on its Setup, and see both changes in History', async ({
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
    const [company] = await agency.account.companies()
    if (!company) throw new Error('the account has no companies')
    // A number bought at the call tracker that nobody has called yet.
    const fresh = await addNumber(agency.account.fake, agency.account.apiKey, {
      companyId: company.id,
      number: '+15550100991',
      source: 'Yard signs',
    })
    await readConnection(agency.admin, agency.connectionId, now)
    const staff = await newStaff(agency.id)
    const client = await addClient(staff.db, now, 'Fernhill Plumbing')
    await linkCompany(
      staff.db,
      agency.id,
      { connectionId: agency.connectionId, companyId: company.id },
      client.id,
    )
    const listed = (await agency.account.numbers()).filter(
      (number) => number.companyId === company.id,
    )

    const { data } = await staff.db.auth.getSession()
    if (!data.session) throw new Error('the staff member is not signed in')
    await page
      .context()
      .addCookies([
        { name: sessionCookie, value: data.session.access_token, url: baseURL },
      ])

    await page.goto(`/clients/${client.id}`)
    await page
      .getByRole('navigation', { name: 'Fernhill Plumbing' })
      .getByRole('link', { name: 'Setup' })
      .click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Setup' }),
    ).toBeVisible()

    // Every number the call tracker lists for the company, and no way to add or remove one.
    const numbers = page
      .getByRole('region', { name: 'Numbers' })
      .locator('tbody tr')
    await expect(numbers).toHaveCount(listed.length)
    await expect(
      page.getByRole('rowheader', { name: fresh.number }),
    ).toBeVisible()
    await expect(
      page
        .getByRole('region', { name: 'Numbers' })
        .getByRole('button', { name: /add|remove|delete/i }),
    ).toHaveCount(0)

    const details = page.getByRole('form', { name: 'Business details' })
    await details.getByLabel('Trade').fill('Plumbing')
    await details.getByLabel('Owner').fill('Rosa Quill')
    await details.getByRole('button', { name: 'Save details' }).click()

    const history = page.getByRole('table', { name: 'History' })
    await expect(
      history.getByRole('row').filter({ hasText: 'Trade' }),
    ).toContainText('Plumbing')

    const row = page.getByRole('row').filter({
      has: page.getByRole('rowheader', { name: fresh.number }),
    })
    await row
      .getByRole('textbox', { name: `Where ${fresh.number} is shown` })
      .fill('Yard signs\nWebsite footer')
    await row
      .getByRole('textbox', { name: `What ${fresh.number} rings` })
      .fill('+15550100100')
    await row.getByRole('button', { name: `Save ${fresh.number}` }).click()

    // Shown in two places, the number is flagged.
    await expect(
      page
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: fresh.number }) }),
    ).toContainText('Shown in 2 places')
    const ringsTo = history
      .getByRole('row')
      .filter({ hasText: `${fresh.number}: Rings to` })
    await expect(ringsTo).toContainText('+15550100100')
    await expect(ringsTo).toContainText(staff.email)
    await expect(ringsTo.getByRole('cell').first()).toHaveText(
      /\d{4}, \d{1,2}:\d{2}/,
    )
    await expect(
      history
        .getByRole('row')
        .filter({ hasText: `${fresh.number}: Shown where` }),
    ).toContainText('Yard signs, Website footer')
    const trade = history.getByRole('row').filter({ hasText: 'Trade' })
    await expect(trade).toContainText(staff.email)
    await expect(trade.getByRole('cell').nth(3)).toHaveText('—')
    await expect(trade.getByRole('cell').nth(4)).toHaveText('Plumbing')

    await page
      .getByRole('heading', { level: 1, name: 'Setup' })
      .scrollIntoViewIfNeeded()
    await page.screenshot({
      path: testInfo.outputPath('setup.png'),
      fullPage: true,
    })
    await page
      .getByRole('heading', { name: 'History' })
      .scrollIntoViewIfNeeded()
    await history.screenshot({ path: testInfo.outputPath('history.png') })
  } finally {
    for (const cleanup of cleanups.reverse()) await cleanup()
  }
})

test('saving a different business detail keeps another staff member’s change', async ({
  browser,
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL')
  const agency = await newAgencyWithoutFake()
  const first = await newStaff(agency.id)
  const second = await newStaff(agency.id)
  const client = await addClient(
    first.db,
    new Date('2026-11-30T12:00:00Z'),
    'Alder Plumbing',
  )
  const secondContext = await browser.newContext({ baseURL })
  try {
    const secondPage = await secondContext.newPage()
    for (const [staff, tab] of [
      [first, page],
      [second, secondPage],
    ] as const) {
      const { data } = await staff.db.auth.getSession()
      if (!data.session) throw new Error('the staff member is not signed in')
      await tab.context().addCookies([
        {
          name: sessionCookie,
          value: data.session.access_token,
          url: baseURL,
        },
      ])
      await tab.goto(`/clients/${client.id}/setup`)
      await expect(tab.getByLabel('Trade')).toBeEnabled()
    }

    await page.getByLabel('Trade').fill('Plumbing')
    await page.getByRole('button', { name: 'Save details' }).click()
    await expect(
      page
        .getByRole('table', { name: 'History' })
        .getByRole('row')
        .filter({
          has: page.getByRole('cell', { name: 'Trade', exact: true }),
        }),
    ).toContainText('Plumbing')

    await secondPage.getByLabel('Owner').fill('Rosa Quill')
    await secondPage.getByRole('button', { name: 'Save details' }).click()
    await expect(
      secondPage
        .getByRole('table', { name: 'History' })
        .getByRole('row')
        .filter({
          has: secondPage.getByRole('cell', { name: 'Owner', exact: true }),
        }),
    ).toContainText('Rosa Quill')

    await secondPage.reload()
    expect(await secondPage.getByLabel('Trade').inputValue()).toBe('Plumbing')
  } finally {
    await secondContext.close()
  }
})
