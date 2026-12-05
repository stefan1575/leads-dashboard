import { expect, test } from '@playwright/test'
import { sessionCookie } from '../../src/server/guard.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'

test('an older healed failure remains available in Recent changes', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('No base URL')
  const { admin, connectionId, id } = await newAgencyWithoutFake()
  for (let index = 0; index < 103; index++) {
    const { error } = await admin.rpc('record_health', {
      p_connection_id: connectionId,
      p_checked_at: new Date(Date.UTC(2026, 10, 30, 12, index)).toISOString(),
      p_findings: [
        {
          part: 'reach',
          status: index % 2 === 0 ? 'ok' : 'failing',
          message: index === 1 ? 'The original tracker outage' : null,
        },
      ],
    })
    if (error) throw new Error(error.message)
  }
  const staff = await newStaff(id)
  const { data } = await staff.db.auth.getSession()
  if (!data.session) throw new Error('No staff session')
  await page
    .context()
    .addCookies([
      { name: sessionCookie, value: data.session.access_token, url: baseURL },
    ])

  await page.goto('/health')
  const changes = page.getByRole('table', { name: 'Recent changes' })
  await expect(changes).toBeVisible()
  await expect(
    changes.getByText('The original tracker outage', { exact: true }),
  ).toHaveCount(1)
})
