import { expect, test } from '@playwright/test'
import { addClient } from '../../src/server/clients.ts'
import { sessionCookie } from '../../src/server/guard.ts'
import { changeSetup } from '../../src/server/setup.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'

const now = new Date('2026-11-30T12:00:00Z')

test('staff add a recipient, switch a Global one off for one client, and see both in History; the page never carries the jobs key', async ({
  page,
  baseURL,
}, testInfo) => {
  if (!baseURL) throw new Error('no baseURL')
  const agency = await newAgencyWithoutFake()
  const staff = await newStaff(agency.id)
  const client = await addClient(staff.db, now, 'Fernhill Plumbing')
  const other = await addClient(staff.db, now, 'Larchmont Glass')
  const key = 'jobs-key-3e5b7d90-made-up'
  await changeSetup(
    staff.db,
    client.id,
    {
      domains: [
        {
          add: {
            name: 'fernhill.example',
            role: 'website',
            owner: 'Client',
            dns: 'Agency',
            mail: 'Made-up Mail Co',
          },
        },
        {
          add: {
            name: 'book-fernhill.example',
            role: 'landing_page',
            owner: 'Agency',
            dns: 'Agency',
            mail: '',
          },
        },
      ],
      jobs: { system: 'Made-up Jobs', access: 'api', key },
    },
    now,
  )

  const { data } = await staff.db.auth.getSession()
  if (!data.session) throw new Error('the staff member is not signed in')
  await page
    .context()
    .addCookies([
      { name: sessionCookie, value: data.session.access_token, url: baseURL },
    ])

  // A Global recipient, added on the agency's Global page.
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Agency' })
    .getByRole('link', { name: 'Global' })
    .click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Global' }),
  ).toBeVisible()
  const addGlobal = page.getByRole('form', { name: 'Add Global recipient' })
  await addGlobal
    .getByRole('textbox', { name: 'Name of the new recipient' })
    .fill('Front desk')
  await addGlobal
    .getByRole('textbox', { name: 'Address of the new recipient' })
    .fill('desk@agency.example')
  await addGlobal.getByRole('button', { name: 'Add Global recipient' }).click()
  await expect(
    page.getByRole('textbox', { name: 'Name of Front desk' }),
  ).toHaveValue('Front desk')
  await expect(
    page
      .getByRole('table', { name: 'History' })
      .getByRole('row')
      .filter({ hasText: 'Front desk, email desk@agency.example' }),
  ).toContainText(staff.email)
  await page.screenshot({
    path: testInfo.outputPath('global.png'),
    fullPage: true,
  })

  await page.goto(`/clients/${client.id}/setup`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Setup' }),
  ).toBeVisible()
  const recipients = page.getByRole('region', { name: 'Recipients' })

  // The client's own recipient, texted about missed calls only.
  const add = recipients.getByRole('form', { name: 'Add recipient' })
  await add
    .getByRole('textbox', { name: 'Name of the new recipient' })
    .fill('Dana Pine')
  await add
    .getByRole('combobox', { name: 'How the new recipient gets messages' })
    .selectOption('text')
  await add
    .getByRole('textbox', { name: 'Address of the new recipient' })
    .fill('(555) 010-0144')
  const kinds = add.getByRole('group', {
    name: 'Messages the new recipient gets',
  })
  await kinds.getByRole('checkbox', { name: 'Answered calls' }).uncheck()
  await kinds.getByRole('checkbox', { name: 'Texts' }).uncheck()
  await add.getByRole('button', { name: 'Add recipient' }).click()
  await expect(
    recipients.getByRole('textbox', { name: 'Address of Dana Pine' }),
  ).toHaveValue('+15550100144')

  // The Global one shows here as from Global, and is switched off for this client alone.
  const fromGlobal = recipients
    .getByRole('table', { name: 'From Global' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: /Front desk/ }) })
  // Its cells: by, address, gets, status, and its switch.
  const status = fromGlobal.getByRole('cell').nth(3)
  await expect(fromGlobal).toContainText('From Global')
  await expect(status).toHaveText('On')
  await fromGlobal
    .getByRole('button', { name: 'Switch off Front desk for this client' })
    .click()
  await expect(status).toHaveText('Off for this client')

  const history = page.getByRole('table', { name: 'History' })
  const added = history.getByRole('row').filter({ hasText: 'Recipient' })
  await expect(added.filter({ hasText: 'Dana Pine' })).toContainText(
    'Dana Pine, text +15550100144',
  )
  const switched = history
    .getByRole('row')
    .filter({ hasText: 'Global recipient Front desk: On for this client' })
  await expect(switched).toContainText(staff.email)
  await expect(switched.getByRole('cell').nth(3)).toHaveText('On')
  await expect(switched.getByRole('cell').nth(4)).toHaveText('Off')

  // The key was saved, and nothing the page holds carries it.
  const jobs = page.getByRole('region', { name: 'Jobs system' })
  await expect(jobs).toContainText('A key is set. It is never shown again.')
  await page.reload()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Setup' }),
  ).toBeVisible()
  expect(await page.content()).not.toContain(key)

  for (const [region, file] of [
    ['Recipients', 'recipients.png'],
    ['Domains', 'domains.png'],
    ['Jobs system', 'jobs.png'],
    ['History', 'history.png'],
  ] as const)
    await page
      .getByRole('region', { name: region })
      .screenshot({ path: testInfo.outputPath(file) })

  // Another client still has it on.
  await page.goto(`/clients/${other.id}/setup`)
  await expect(
    page
      .getByRole('table', { name: 'From Global' })
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: /Front desk/ }) })
      .getByRole('cell')
      .nth(3),
  ).toHaveText('On')
  await expect(
    page
      .getByRole('table', { name: 'From Global' })
      .getByRole('button', { name: 'Switch off Front desk for this client' }),
  ).toBeVisible()
})
