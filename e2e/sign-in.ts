import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/** Opens a one-time sign-in link and signs in with it. */
export async function signInWith(page: Page, link: string): Promise<void> {
  await page.goto(link)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
}

/** Waits until the page's own code runs, so a click is handled by the app rather than loading a new page. */
export async function waitForTheApp(page: Page): Promise<void> {
  await page.waitForFunction(() => '__TSR_ROUTER__' in window)
}
