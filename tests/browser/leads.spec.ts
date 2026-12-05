import { systemClock } from '../../src/lib/clock.ts'
import { expect, test } from '@playwright/test'
import { leadStateNames, leadStates } from '../../src/domain/lead.ts'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

// The app counts its period back from the clock, so the test's data is made up to the clock too.
const now = systemClock.now()

test('staff open a client’s Leads, switch between the states, and open a Lead’s conversation', async ({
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
    await expect(
      page.getByRole('heading', { level: 1, name: 'Leads' }),
    ).toBeVisible()
    const tabs = page.getByRole('navigation', { name: 'Lead states' })
    const rows = page
      .getByRole('table', { name: 'Leads', exact: true })
      .locator('tbody tr')
    const states = rows.locator('td:nth-child(2)')
    // A tab's name is its label and count, and "Reached" is part of "Never reached", so match all of it.
    const tab = (label: string) =>
      tabs.getByRole('link', { name: new RegExp(`^${label} [0-9]+$`) })
    const countOf = async (label: string): Promise<number> =>
      Number(await tab(label).locator('span').textContent())
    const all = await countOf('All')
    expect(all).toBeGreaterThan(0)
    await expect(rows).toHaveCount(all)
    await page.screenshot({
      path: testInfo.outputPath('leads.png'),
      fullPage: true,
    })

    let added = 0
    for (const state of leadStates) {
      const name = leadStateNames[state]
      await tab(name).click()
      await expect(tab(name)).toHaveAttribute('aria-current', 'page')
      const count = await countOf(name)
      // Every row shown is in the tab's state; two tabs can have as many rows, so check each row's state.
      await expect(states).toHaveText(Array.from({ length: count }, () => name))
      added += count
      await page.screenshot({
        path: testInfo.outputPath(`leads-${state}.png`),
        fullPage: true,
      })
    }
    expect(added).toBe(all)

    // Open the Lead whose conversation goes both ways and has a recording to play.
    await tab('Needs follow-up').click()
    await expect(tab('Needs follow-up')).toHaveAttribute('aria-current', 'page')
    await expect(states).toHaveText(
      Array.from(
        { length: await countOf('Needs follow-up') },
        () => 'Needs follow-up',
      ),
    )
    const conversation = page.getByRole('complementary')
    let opened = false
    for (const row of await rows.all()) {
      const person = row.getByRole('link')
      const who = await person.textContent()
      await person.click()
      await expect(row).toHaveAttribute('aria-current', 'true')
      await expect(conversation).toHaveAccessibleName(
        `Conversation with ${who ?? ''}`,
      )
      if (
        (await conversation
          .getByRole('listitem', { name: /^Outgoing/ })
          .count()) > 0 &&
        (await conversation.locator('audio').count()) > 0
      ) {
        opened = true
        break
      }
    }
    expect(opened).toBe(true)
    const turns = conversation.getByRole('listitem')
    expect(await turns.count()).toBeGreaterThan(2)
    await expect(turns.first()).toHaveAccessibleName(/^Incoming/)
    await page.screenshot({
      path: testInfo.outputPath('leads-conversation.png'),
      fullPage: true,
    })
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})
