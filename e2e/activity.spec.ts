import { expect, test } from '@playwright/test'

import { deliverCall } from './deliver'
import { signInWith, waitForTheApp } from './sign-in'
import { fakePort, firstLink } from './where'
import type { APIRequestContext } from '@playwright/test'

test("staff open a client's Activity and play a call's recording", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await signInWith(page, firstLink('activity@example.test'))

  // A client of its own, linked to one of the call tracker's companies.
  const client = 'Activity Test Roofing'
  await expect(async () => {
    await page.goto('/clients')
    await waitForTheApp(page)
    await page.getByLabel('Add a client').fill(client)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('link', { name: client })).toBeVisible({
      timeout: 5000,
    })
  }).toPass({ timeout: 60_000 })

  // The call tracker's own companies arrive with its first read; the last of them by name is this test's.
  const rows = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: /^co_\d+$/ }) })
  await expect(async () => {
    await page.goto('/call-tracker')
    await waitForTheApp(page)
    await expect(rows.first()).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  const row = rows.last()
  const company = (await row.getByRole('cell').first().innerText()).trim()
  const companyId = (await row.getByRole('cell').nth(1).innerText()).trim()
  await page.getByLabel(`Client for ${company}`).selectOption({ label: client })
  await expect(
    page.getByRole('button', { name: `Unlink ${company}` }),
  ).toBeVisible()

  // One call before the 30 days, and one to a company that is not the client's.
  const day = 24 * 60 * 60 * 1000
  await deliverCall(request, {
    id: 'activity-older',
    companyId,
    contactName: 'Caller before the 30 days',
    finishedAt: new Date(Date.now() - 31 * day),
  })
  await deliverCall(request, {
    id: 'activity-elsewhere',
    companyId: 'activity-other-company',
    contactName: 'Caller to another company',
    finishedAt: new Date(Date.now() - day),
  })

  // Its Activity, through the sidebar.
  await page.getByRole('button', { name: 'Switch from Agency' }).click()
  await page
    .getByRole('dialog', { name: 'Switch to' })
    .getByRole('link', { name: client })
    .click()
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Activity' })
    .click()
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
  const play = page.getByRole('button', { name: /^Play the recording/ })
  await expect(async () => {
    await page.reload()
    await waitForTheApp(page)
    await expect(play.first()).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })

  // A heading per day, newest first; only this client's calls and texts, in the 30 days.
  const headings = page.getByRole('heading', { level: 2 })
  expect(await headings.count()).toBeGreaterThan(1)
  const days = (await headings.allInnerTexts()).map((d) => Date.parse(d))
  expect(days).toEqual([...days].sort((a, b) => b - a))
  await expect(page.getByText('Caller before the 30 days')).toHaveCount(0)
  await expect(page.getByText('Caller to another company')).toHaveCount(0)
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: /In call/ })
      .first(),
  ).toBeVisible()
  await expect(page.getByText(/Answered · \d+:\d\d/).first()).toBeVisible()

  // The company's newest text of the 30 days, as the call tracker has it, is there with its words.
  const text = await newestText(
    request,
    companyId,
    new Date(Date.now() - 30 * day),
  )
  await expect(
    page
      .getByRole('row')
      .filter({
        hasText: `${text.direction === 'inbound' ? 'In' : 'Out'} text`,
      })
      .filter({ hasText: `“${text.body}”` })
      .first(),
  ).toBeVisible()
  await page.screenshot({
    path: test.info().outputPath('activity.png'),
    fullPage: true,
  })

  // Play an answered call's recording, then seek in it.
  const opened = play.first()
  const label = await opened.getAttribute('aria-label')
  const who = (label ?? '').replace('Play the recording of the call with ', '')
  await opened.click()
  const audio = page.getByLabel(`Recording of the call with ${who}`, {
    exact: true,
  })
  await expect(audio).toBeVisible()
  await expect
    .poll(() =>
      audio.evaluate((a: HTMLAudioElement) => !a.paused && a.currentTime > 0),
    )
    .toBe(true)
  const duration = await audio.evaluate((a: HTMLAudioElement) => a.duration)
  expect(duration).toBeGreaterThan(1)
  const seekedTo = await audio.evaluate(
    (a: HTMLAudioElement, to: number) =>
      new Promise<number>((resolve) => {
        a.pause()
        a.addEventListener(
          'seeked',
          () => {
            resolve(a.currentTime)
          },
          { once: true },
        )
        a.currentTime = to
      }),
    duration - 0.5,
  )
  expect(seekedTo).toBeCloseTo(duration - 0.5, 1)
  await opened.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('activity-call.png') })

  // The recording is behind the staff guard like every page.
  const src = await audio.evaluate((a: HTMLAudioElement) => a.src)
  const outside = await request.get(src, { maxRedirects: 0 })
  expect(outside.status()).not.toBe(200)
  const inside = await page.request.get(src, {
    headers: { range: 'bytes=10-19' },
  })
  expect(inside.status()).toBe(206)
  expect(inside.headers()['content-range']).toMatch(/^bytes 10-19\/\d+$/)

  // On a narrower screen a text's words still stay inside their column.
  await page.setViewportSize({ width: 1024, height: 768 })
  const textDetail = page
    .getByRole('cell', { name: `“${text.body}”`, exact: true })
    .first()
  const overflow = await textDetail.evaluate((cell) => {
    const words = document.createRange()
    words.selectNodeContents(cell)
    return Math.max(
      0,
      ...Array.from(
        words.getClientRects(),
        (fragment) => fragment.right - cell.getBoundingClientRect().right,
      ),
    )
  })
  expect(overflow, 'message text must stay inside its cell').toBeLessThan(1)
  await textDetail.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('activity-narrow.png') })
})

interface TrackerText {
  direction: 'inbound' | 'outbound'
  body: string
  sentAt: string
}

/** The newest text the fake call tracker holds for a company since a time. */
async function newestText(
  request: APIRequestContext,
  companyId: string,
  since: Date,
): Promise<TrackerText> {
  const texts: Array<TrackerText> = []
  for (let page = 1; ; page += 1) {
    const res = await request.get(
      `http://localhost:${String(fakePort)}/v1/texts`,
      {
        params: { company: companyId, since: since.toISOString(), page },
        headers: { authorization: 'Bearer fake-api-key' },
      },
    )
    expect(res.status()).toBe(200)
    const body = (await res.json()) as {
      data: Array<TrackerText>
      hasMore: boolean
    }
    texts.push(...body.data)
    if (!body.hasMore) break
  }
  const newest = texts.sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0]
  if (newest === undefined) throw new Error(`No texts for ${companyId}`)
  return newest
}
