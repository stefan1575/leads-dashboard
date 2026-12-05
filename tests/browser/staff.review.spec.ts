import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { newAgency, newAgencyWithoutFake } from '../support/agencies.ts'
import { addStaff } from '../../src/server/staff.ts'

const now = new Date('2026-11-30T12:00:00Z')
const run = promisify(execFile)

async function signInWith(page: Page, link: string): Promise<void> {
  await page.goto(link)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Deliveries' })).toBeVisible()
}

async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  return context.newPage()
}

test('the first staff member signs in with the link add-staff prints, adds a person, and that person signs in', async ({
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
    const first = `robin.first-${randomUUID().slice(0, 8)}@example.test`
    const second = `sam.second-${randomUUID().slice(0, 8)}@example.test`

    for (const path of ['/', '/deliveries', '/staff']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
      await expect(page.getByRole('navigation')).toHaveCount(0)
    }

    const printed = await run(process.execPath, [
      'scripts/add-staff.ts',
      first,
      '--agency',
      agency.id,
      '--app',
      baseURL,
    ])
    const firstLink = printed.stdout.trim()
    expect(firstLink.startsWith(`${baseURL}/sign-in?token=`)).toBe(true)

    await page.goto(firstLink)
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('sign-in.png') })
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(
      page.getByRole('heading', { name: 'Deliveries' }),
    ).toBeVisible()
    await expect(page.getByRole('banner')).toContainText(first)

    await page.getByRole('link', { name: 'Staff' }).click()
    await expect(page.getByRole('heading', { name: 'Staff' })).toBeVisible()
    await expect(page.getByRole('row', { name: first })).toContainText('(you)')
    await page.getByRole('textbox', { name: 'Email' }).fill(second)
    await page.getByRole('button', { name: 'Make a link' }).click()
    const secondLink = await page
      .getByRole('textbox', { name: `Sign-in link for ${second}` })
      .inputValue()
    await expect(page.getByRole('row', { name: second })).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('staff.png'),
      fullPage: true,
    })

    const secondPage = await newPage(browser)
    await signInWith(secondPage, secondLink)
    await secondPage.goto('/staff')
    await expect(secondPage.getByRole('row', { name: first })).toBeVisible()
    await expect(secondPage.getByRole('row', { name: second })).toContainText(
      '(you)',
    )

    const reused = await newPage(browser)
    await reused.goto(firstLink)
    await reused.getByRole('button', { name: 'Sign in' }).click()
    await expect(reused.getByRole('alert')).toContainText(
      'This link has been used or has expired',
    )
    await reused.goto('/deliveries')
    await expect(reused.getByRole('heading', { name: 'Sign in' })).toBeVisible()

    const row = page.getByRole('row', { name: second })
    await row.getByRole('button', { name: 'Remove' }).click()
    await row.getByRole('button', { name: 'Yes, remove' }).click()
    await expect(page.getByRole('row', { name: second })).toHaveCount(0)
    await secondPage.reload()
    await expect(
      secondPage.getByRole('heading', { name: 'Sign in' }),
    ).toBeVisible()
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})

test('a staff member can retry a one-time link after a dropped sign-in request', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL')
  const { id, admin } = await newAgencyWithoutFake()
  const { link } = await addStaff(
    admin,
    id,
    `robin-${randomUUID()}@example.test`,
    baseURL,
  )
  await page.goto(link)
  const signInButton = page.getByRole('button', { name: 'Sign in' })
  await expect(signInButton).toBeEnabled()

  let dropped = false
  await page.route('**/*', async (route) => {
    if (!dropped && route.request().method() === 'POST') {
      dropped = true
      await route.abort('internetdisconnected')
      return
    }
    await route.continue()
  })
  const failed = page.waitForEvent('requestfailed')
  await signInButton.click()
  await failed
  expect(dropped).toBe(true)
  await expect(signInButton).toBeEnabled()
  await signInButton.click()
  await expect(page.getByRole('heading', { name: 'Deliveries' })).toBeVisible()
})
