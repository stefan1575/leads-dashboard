import { systemClock } from '../../src/lib/clock.ts'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import {
  addClient,
  linkCompany,
  unassignedMessages,
} from '../../src/server/clients.ts'
import { clientLeads } from '../../src/server/leads.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { countOf } from '../../src/ui/messages.tsx'
import { newAgency, newStaff } from '../support/agencies.ts'

// The app counts its period back from the clock, so the test's data is made up to the clock too.
const now = systemClock.now()
const run = promisify(execFile)

test('staff sign in and land on the Dashboard, every active client’s numbers equal its Leads page, and a row opens that client’s Leads', async ({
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
    // Two companies get a client each; the third waits in Unassigned.
    const [first, second] = await agency.account.companies()
    if (!first || !second) throw new Error('the account has too few companies')
    const clients = []
    for (const company of [first, second]) {
      const client = await addClient(staff.db, agency.id, company.name)
      await linkCompany(
        staff.db,
        agency.id,
        { connectionId: agency.connectionId, companyId: company.id },
        client.id,
      )
      clients.push(client)
    }
    const empty = await addClient(staff.db, agency.id, 'Nothing Linked Yet')

    const email = `dana.dash-${randomUUID().slice(0, 8)}@example.test`
    const printed = await run(process.execPath, [
      'scripts/add-staff.ts',
      email,
      '--agency',
      agency.id,
      '--app',
      baseURL,
    ])
    await page.goto(printed.stdout.trim())
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: 'Agency' }).getByRole('link', {
        name: 'Dashboard',
      }),
    ).toHaveClass(/font-medium/)

    const table = page.getByRole('table', { name: 'Clients' })
    const rows = table.locator('tbody tr')
    await expect(rows).toHaveCount(3)
    for (const client of [...clients, empty]) {
      const counts = (await clientLeads(staff.db, client.id, now)).counts
      const cells = rows.filter({ hasText: client.name }).locator('td')
      await expect(cells.nth(1)).toHaveText(String(counts.all))
      await expect(cells.nth(2)).toHaveText(String(counts['never-reached']))
      await expect(cells.nth(3)).toHaveText(String(counts['needs-follow-up']))
    }
    await expect(rows.last()).toContainText('Nothing Linked Yet')
    await expect(rows.last()).toContainText('None yet')

    const unassigned = page.getByRole('region', { name: 'Unassigned' })
    const waiting = (await unassignedMessages(staff.db, 1)).total
    expect(waiting).toBeGreaterThan(0)
    await expect(unassigned).toContainText(`${countOf(waiting)} are waiting`)
    await page.screenshot({
      path: testInfo.outputPath('dashboard.png'),
      fullPage: true,
    })

    await unassigned.getByRole('link').click()
    await expect(
      page.getByRole('heading', { name: 'Unassigned' }),
    ).toBeVisible()
    await page.goBack()

    const [opened] = clients
    if (!opened) throw new Error('no client')
    await rows.filter({ hasText: opened.name }).locator('td').nth(2).click()
    await expect(page).toHaveURL(new RegExp(`/clients/${opened.id}$`))
    await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible()
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})
