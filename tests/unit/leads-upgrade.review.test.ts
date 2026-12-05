import { expect, test } from 'vitest'
import { databaseBefore, sqlTimeout } from '../support/database.ts'

test(
  'applying the Leads migration lists people whose messages and client link already exist',
  async ({ onTestFinished }) => {
    const leadsMigration = '20261205050000_leads.sql'
    const db = await databaseBefore(onTestFinished, leadsMigration)
    // The rows a database held before Leads: a client linked to one company, whose messages are with
    // three people, one of them written two ways, and a message to a company no client has.
    await db.sql(`
      insert into public.agencies (id, name)
        values ('00000000-0000-4000-8000-000000000001', 'Test Agency');
      insert into public.call_tracker_connections (id, agency_id, api_url, api_key, webhook_secret)
        values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001',
                'http://call-tracker.invalid', 'key', 'secret');
      insert into public.clients (id, agency_id, name)
        values ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'Larkspur Electric');
      insert into public.company_links (agency_id, connection_id, company_id, client_id)
        values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
                'co_linked', '00000000-0000-4000-8000-000000000003');
      with delivery as (
        insert into public.deliveries
          (agency_id, connection_id, received_at, channel, kind, request, status, body, accepted)
        values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
                '2026-11-30T12:00:00Z', 'api', 'texts', '/v1/texts', 200, '\\x00', true)
        returning id
      )
      insert into public.messages
        (agency_id, connection_id, kind, tracker_id, company_id, tracking_number, customer_number,
         direction, at, body, delivery_id, from_channel)
      select '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'text',
             tracker_id, company_id, '+12025550100', customer_number, 'inbound',
             '2026-11-29T12:00:00Z', 'Hello', delivery.id, 'api'
      from delivery, (values
        ('t1', 'co_linked', '+12025550101'),
        ('t2', 'co_linked', '(202) 555-0101'),
        ('t3', 'co_linked', '2025550102'),
        ('t4', 'co_linked', '+1 202 555 0103'),
        ('t5', 'co_other', '+12025550199')
      ) as written (tracker_id, company_id, customer_number);
    `)

    await db.migrate(leadsMigration)

    const leads = await db.sql(
      `select number from public.leads where client_id = '00000000-0000-4000-8000-000000000003' order by number;`,
    )
    expect(leads.trim().split('\n')).toEqual([
      '+12025550101',
      '+12025550102',
      '+12025550103',
    ])
  },
  sqlTimeout,
)
