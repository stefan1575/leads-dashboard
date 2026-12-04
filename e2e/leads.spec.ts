import { expect, test } from '@playwright/test'

import { sign } from '../fake/call-tracker/fake'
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

/** A number at the top of the Leads page, in the analytics of the last 30 days. */
async function statCount(page: Page, label: string): Promise<number> {
  const value = page
    .getByRole('region', { name: 'Last 30 days' })
    .locator('div', {
      has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }),
    })
    .locator('dd > span')
    .first()
  return Number(await value.innerText())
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

  // With no company yet, nobody is in its analytics: zeros and empty charts.
  await page.getByRole('link', { name: client }).click()
  await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible()
  for (const label of ['Reached out', ...tabs])
    expect(await statCount(page, label)).toBe(0)
  await expect(
    page.getByText('Nobody reached out in the last 30 days.'),
  ).toBeVisible()
  await expect(
    page
      .getByRole('region', { name: 'People by Source' })
      .getByText('Nobody called or texted in the last 30 days.'),
  ).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('analytics-empty.png'),
  })

  const rows = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: /^co_\d+$/ }) })
  await expect(async () => {
    await page.goto('/call-tracker')
    await waitForTheApp(page)
    await expect(rows.first()).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  // The second company: the Clients test takes the first, the Activity test the last.
  const row = rows.nth(1)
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

  // The analytics at the top: the same numbers as the tabs. Reached out is
  // All, and its new are the Leads marked New.
  expect(await statCount(page, 'Reached out')).toBe(all)
  const markedNew = await leadRows
    .filter({ has: page.getByText('New', { exact: true }) })
    .count()
  await expect(
    page
      .getByRole('region', { name: 'Last 30 days' })
      .getByText(`${String(markedNew)} new`, { exact: true }),
  ).toBeVisible()
  for (const [index, name] of tabs.entries())
    expect(await statCount(page, name)).toBe(counts[index])
  const weeks = page
    .getByRole('region', { name: 'People who reached out by week' })
    .getByRole('listitem')
  await expect(weeks).toHaveCount(26)
  const sources = page
    .getByRole('region', { name: 'People by Source' })
    .getByRole('row')
    .filter({ has: page.getByRole('cell') })
  const bySource = await sources.evaluateAll((found) =>
    found.map((tr) =>
      [...tr.querySelectorAll('td')]
        .slice(1)
        .map((td) => Number(td.textContent)),
    ),
  )
  expect(bySource.reduce((sum, [people = 0]) => sum + people, 0)).toBe(all)
  expect(bySource.reduce((sum, [, never = 0]) => sum + never, 0)).toBe(
    counts[0],
  )
  await page.screenshot({ path: test.info().outputPath('analytics.png') })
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
  // The All tab's Leads come slowly here, as they may on a busy machine: All
  // is marked as the shown tab at once, while the tab before is still listed,
  // so the Lead is opened only once its link is All's, which names no tab.
  const calledBack = await calledBackNumber(request, companyId)
  await page.route('**/_serverFn/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await page
    .getByRole('navigation', { name: 'Lead states' })
    .getByRole('link', { name: /^All \d+$/ })
    .click()
  const calledBackLink = page.getByRole('link', {
    name: calledBack,
    exact: true,
  })
  await expect(calledBackLink).toHaveAttribute('href', /\/lead\/\d+$/, {
    timeout: 20_000,
  })
  // Requests still held back finish before the rest goes at full speed.
  await page.unrouteAll({ behavior: 'wait' })
  await calledBackLink.click()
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

  // A client-initiated call precedes this person's first inbound call.
  const number = '+12065550100'
  const outboundAt = new Date(Date.now() - 40 * 86_400_000)
  const inboundAt = new Date(Date.now() - 2 * 86_400_000)
  for (const [direction, source, at] of [
    ['outbound', 'Outbound Line', outboundAt],
    ['inbound', 'Website', inboundAt],
  ] as const) {
    const body = JSON.stringify({
      type: 'call.finished',
      call: {
        id: `review-first-reach-${direction}`,
        companyId,
        trackingNumberId: 'review-number',
        trackingNumber: '+12065550199',
        source,
        contactNumber: number,
        contactName: 'Review Contact',
        direction,
        status: 'answered',
        startedAt: at.toISOString(),
        finishedAt: new Date(at.getTime() + 1000).toISOString(),
        durationSeconds: 1,
        hasRecording: false,
      },
    })
    const delivery = await request.post('/api/webhooks/call-tracker', {
      data: body,
      headers: {
        'content-type': 'application/json',
        'x-call-tracker-signature': sign('fake-webhook-secret', body),
      },
    })
    expect(delivery.status()).toBe(200)
  }
  await page.reload()
  await page.getByRole('link', { name: number, exact: true }).click()
  const inboundDate = await page.evaluate(
    (at) =>
      new Date(at).toLocaleDateString(undefined, {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    inboundAt.toISOString(),
  )
  await expect(page.getByText('first reached', { exact: false })).toContainText(
    `first reached ${client} through Website on ${inboundDate}`,
  )
  await page.screenshot({
    path: test.info().outputPath('first-reached.png'),
  })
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
