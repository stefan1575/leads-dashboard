import { expect, test } from '@playwright/test'

import { signInWith, waitForTheApp } from './sign-in'
import { fakePort, firstLink } from './where'
import type { APIRequestContext, Page } from '@playwright/test'

const tabs = ['Never reached', 'Needs follow-up', 'Reached'] as const

/** The count a tab of Leads shows beside its name. */
async function tabCount(page: Page, name: string): Promise<number> {
  const tab = page
    .getByRole('navigation', { name: 'Lead states' })
    .getByRole('link', { name: new RegExp(`^${name} \\d+$`) })
  const label = await tab.innerText()
  return Number(label.replace(/\D/g, ''))
}

test("staff open a client's Leads, switch tabs and open a Lead's conversation", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await signInWith(page, firstLink('leads@example.test'))

  // A client of its own, linked to one of the call tracker's companies.
  const client = 'Leads Test Plumbing'
  await expect(async () => {
    await page.goto('/clients')
    await waitForTheApp(page)
    await page.getByLabel('Add a client').fill(client)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('link', { name: client })).toBeVisible({
      timeout: 5000,
    })
  }).toPass({ timeout: 60_000 })
  const rows = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: /^co_\d+$/ }) })
  await expect(async () => {
    await page.goto('/call-tracker')
    await waitForTheApp(page)
    await expect(rows.first()).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  // Not the last company, which the Activity test takes.
  const row = rows.first()
  const company = (await row.getByRole('cell').first().innerText()).trim()
  const companyId = (await row.getByRole('cell').nth(1).innerText()).trim()
  await page.getByLabel(`Client for ${company}`).selectOption({ label: client })
  await expect(
    page.getByRole('button', { name: `Unlink ${company}` }),
  ).toBeVisible()

  // Picking the client opens its Leads.
  await page.getByRole('button', { name: 'Switch from Agency' }).click()
  await page
    .getByRole('dialog', { name: 'Switch to' })
    .getByRole('link', { name: client })
    .click()
  await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible()
  const leadRows = page.getByRole('row').filter({ has: page.getByRole('link') })
  // The call tracker's texts come with its next read, so wait for every state to have someone.
  await expect(async () => {
    await page.reload()
    await waitForTheApp(page)
    await expect(leadRows.first()).toBeVisible({ timeout: 1000 })
    for (const name of tabs)
      expect(await tabCount(page, name)).toBeGreaterThan(0)
  }).toPass({ timeout: 60_000 })

  // One row per person, and the three states add up to All.
  const all = await tabCount(page, 'All')
  const counts = await Promise.all(tabs.map((name) => tabCount(page, name)))
  expect(counts.reduce((a, b) => a + b, 0)).toBe(all)
  await expect(leadRows).toHaveCount(all)
  const numbers = await leadRows.getByRole('link').allInnerTexts()
  expect(new Set(numbers).size).toBe(numbers.length)
  await expect(page.getByText('New', { exact: true }).first()).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('leads.png'),
    fullPage: true,
  })

  // Each tab lists only the Leads in its state, as many as it counts.
  for (const name of tabs) {
    await page
      .getByRole('navigation', { name: 'Lead states' })
      .getByRole('link', { name: new RegExp(`^${name} \\d+$`) })
      .click()
    await expect(
      page
        .getByRole('navigation', { name: 'Lead states' })
        .locator('[aria-current="page"]'),
    ).toContainText(name)
    await expect(leadRows.first()).toContainText(name, { timeout: 20_000 })
    const count = await tabCount(page, name)
    await expect(leadRows).toHaveCount(count)
    const states = await leadRows.locator('td:nth-child(2)').allInnerTexts()
    expect(new Set(states)).toEqual(new Set([name]))
    await page.screenshot({
      path: test
        .info()
        .outputPath(`leads-${name.toLowerCase().replace(/\W+/g, '-')}.png`),
      fullPage: true,
    })
  }

  // Someone the client called back and reached: both sides of their conversation.
  const calledBack = await calledBackNumber(request, companyId)
  await page
    .getByRole('navigation', { name: 'Lead states' })
    .getByRole('link', { name: /^All \d+$/ })
    .click()
  await page.getByRole('link', { name: calledBack, exact: true }).click()
  await expect(page.getByRole('link', { name: /All Leads$/ })).toBeVisible()
  const audio = page.getByLabel(/^Recording of the call at /).first()
  await expect(async () => {
    await page.reload()
    await waitForTheApp(page)
    await expect(audio).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  const items = page.getByRole('listitem')
  await expect(items.filter({ hasText: client }).first()).toBeVisible()
  await expect(
    page.getByRole('listitem', { name: /from them$/ }).first(),
  ).toBeVisible()
  const times = await items
    .locator('time')
    .evaluateAll((found) => found.map((t) => t.getAttribute('datetime') ?? ''))
  expect(times.length).toBeGreaterThan(1)
  expect(times).toEqual([...times].sort())

  // Its recording plays in place.
  await audio.evaluate((a: HTMLAudioElement) => a.play())
  await expect
    .poll(() =>
      audio.evaluate((a: HTMLAudioElement) => !a.paused && a.currentTime > 0),
    )
    .toBe(true)
  await audio.evaluate((a: HTMLAudioElement) => {
    a.pause()
  })
  await page.screenshot({
    path: test.info().outputPath('lead-conversation.png'),
    fullPage: true,
  })

  // Back to the tab it was opened from.
  await page.getByRole('link', { name: /All Leads$/ }).click()
  await expect(
    page
      .getByRole('navigation', { name: 'Lead states' })
      .locator('[aria-current="page"]'),
  ).toContainText('All')
})

/** The number of someone a company called back and reached in the last 30 days, as the call tracker has it. */
async function calledBackNumber(
  request: APIRequestContext,
  companyId: string,
): Promise<string> {
  const since = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString()
  for (let page = 1; ; page += 1) {
    const res = await request.get(
      `http://localhost:${String(fakePort)}/v1/calls`,
      {
        params: { company: companyId, since, page },
        headers: { authorization: 'Bearer fake-api-key' },
      },
    )
    expect(res.status()).toBe(200)
    const body = (await res.json()) as {
      data: Array<{
        direction: 'inbound' | 'outbound'
        status: 'answered' | 'missed'
        contactNumber: string
      }>
      hasMore: boolean
    }
    const back = body.data.find(
      (c) => c.direction === 'outbound' && c.status === 'answered',
    )
    if (back !== undefined) return back.contactNumber
    if (!body.hasMore) throw new Error(`No call back for ${companyId}`)
  }
}
