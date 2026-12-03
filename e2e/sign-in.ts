import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/** What a page's window holds for `waitForTheApp`, once `watchTheApp` has run in it. */
interface Watched {
  __appRendered?: boolean
  __TSR_ROUTER__?: {
    subscribe: (event: 'onRendered', listener: () => void) => unknown
  }
}

/**
 * Has every page notice the router's first render. The router is made before
 * the page hydrates, and once that first render is done it puts the page back
 * at the top, so until then a click aimed lower down can land on something
 * else.
 */
export async function watchTheApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const watched = window as Watched
    watched.__appRendered = false
    let router: Watched['__TSR_ROUTER__']
    Object.defineProperty(window, '__TSR_ROUTER__', {
      configurable: true,
      get: () => router,
      set: (made: Watched['__TSR_ROUTER__']) => {
        router = made
        made?.subscribe('onRendered', () => {
          watched.__appRendered = true
        })
      },
    })
  })
}

/** Opens a one-time sign-in link and signs in with it. */
export async function signInWith(page: Page, link: string): Promise<void> {
  await watchTheApp(page)
  await page.goto(link)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
}

/**
 * Waits until the page's own code runs and has rendered its first page, so a
 * click is handled by the app rather than loading a new page, and lands where
 * it was aimed. Needs `signInWith` or `watchTheApp` first.
 */
export async function waitForTheApp(page: Page): Promise<void> {
  const watched = await page.evaluate(
    () => (window as Watched).__appRendered !== undefined,
  )
  if (!watched)
    throw new Error('waitForTheApp needs signInWith or watchTheApp first')
  await page.waitForFunction(() => (window as Watched).__appRendered === true)
}
