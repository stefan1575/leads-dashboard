import { expect, test } from 'vitest'
import { toBytea } from '../../src/server/db.ts'
import { newAgencyWithoutFake, newStaff } from '../support/agencies.ts'
import { newUser } from '../support/users.ts'

const now = new Date('2026-11-30T12:00:00Z')

/** One delivery and the Message derived from it, made up and written straight to the agency. */
async function oneMessage(
  agency: Awaited<ReturnType<typeof newAgencyWithoutFake>>,
): Promise<void> {
  const delivery = await agency.admin
    .from('deliveries')
    .insert({
      agency_id: agency.id,
      connection_id: agency.connectionId,
      received_at: now.toISOString(),
      channel: 'api',
      kind: 'texts',
      request: '/v1/texts',
      status: 200,
      body: toBytea(new TextEncoder().encode('{"texts":[]}')),
      accepted: true,
      item_count: 1,
    })
    .select('id')
    .single()
  if (delivery.error) throw new Error(delivery.error.message)
  const message = await agency.admin.from('messages').insert({
    agency_id: agency.id,
    connection_id: agency.connectionId,
    kind: 'text',
    tracker_id: 'tx_1',
    company_id: 'co_1',
    tracking_number: '+13035550100',
    customer_number: '+13035550199',
    direction: 'inbound',
    at: now.toISOString(),
    body: 'Hello, is this the made-up plumber?',
    delivery_id: delivery.data.id,
    from_channel: 'api',
  })
  if (message.error) throw new Error(message.error.message)
}

test('a staff member of one agency sees none of another agency’s rows', async () => {
  const one = await newAgencyWithoutFake()
  const other = await newAgencyWithoutFake()
  await oneMessage(one)
  await oneMessage(other)
  const oneStaff = await newStaff(one.id)
  await newStaff(other.id)
  const { data: me } = await oneStaff.db.auth.getUser()

  const agencies = await oneStaff.db.from('agencies').select('id')
  expect(agencies.data).toEqual([{ id: one.id }])
  const staff = await oneStaff.db.from('staff').select('user_id, agency_id')
  expect(staff.data).toEqual([{ user_id: me.user?.id, agency_id: one.id }])
  const listed = await oneStaff.db.rpc('my_agency_staff')
  expect(listed.data).toEqual([{ user_id: me.user?.id, email: oneStaff.email }])

  for (const table of ['deliveries', 'messages'] as const) {
    const rows = await oneStaff.db.from(table).select('agency_id')
    expect(rows.error).toBeNull()
    expect(rows.data?.length, table).toBeGreaterThan(0)
    expect(new Set(rows.data?.map((row) => row.agency_id)), table).toEqual(
      new Set([one.id]),
    )
  }
  const connections = await oneStaff.db
    .from('call_tracker_connections')
    .select('id')
  expect(connections.data).toEqual([])
})

test('nobody but the secret key can look a person up by email', async () => {
  const user = await newUser()
  const asked = await user.db.rpc('user_id_by_email', { email: user.email })
  expect(asked.error).not.toBeNull()
})
