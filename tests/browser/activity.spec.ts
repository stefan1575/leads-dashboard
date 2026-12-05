import { systemClock } from '../../src/lib/clock.ts'
import { expect, test } from '@playwright/test'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency, newStaff } from '../support/agencies.ts'

// The app counts its period back from the clock, so the test's data is made up to the clock too.
const now = systemClock.now()

test('staff open a client’s Activity, see its calls and texts by day, and play and seek a call’s recording', async ({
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
    await page
      .getByRole('navigation', { name: company.name })
      .getByRole('link', { name: 'Activity' })
      .click()
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    const days = page.getByRole('main').getByRole('region')
    await expect(days.first()).toBeVisible()
    expect(await days.count()).toBeGreaterThan(1)
    await page.screenshot({
      path: testInfo.outputPath('activity.png'),
      fullPage: true,
    })

    const call = page.getByRole('group').filter({ hasText: 'Answered' }).first()
    await call.locator('summary').click()
    const player = call.locator('audio')
    await expect(player).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('activity-call.png') })

    const played = await player.evaluate(
      (audio: HTMLAudioElement) =>
        new Promise<{ duration: number; at: number }>((resolve, reject) => {
          audio.muted = true
          audio.addEventListener('error', () => {
            reject(new Error('the recording did not load'))
          })
          audio.addEventListener(
            'playing',
            () => {
              audio.addEventListener(
                'seeked',
                () => {
                  resolve({ duration: audio.duration, at: audio.currentTime })
                },
                { once: true },
              )
              audio.currentTime = audio.duration * 0.75
            },
            { once: true },
          )
          audio.play().catch(reject)
        }),
    )
    expect(played.duration).toBeGreaterThan(1)
    expect(played.at).toBeGreaterThanOrEqual(played.duration * 0.7)
  } finally {
    for (const cleanup of cleanups) await cleanup()
  }
})
