import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { addClient, linkCompany } from '../../src/server/clients.ts'
import { readConnection } from '../../src/server/intake/read.ts'
import { newAgency, newStaff } from '../support/agencies.ts'
import { ownerSql, sqlTimeout } from '../support/database.ts'

test(
  'applying the Leads migration lists people whose messages and client link already exist',
  async ({ onTestFinished }) => {
    const now = new Date('2026-11-30T12:00:00Z')
    const agency = await newAgency(onTestFinished, { now })
    await readConnection(agency.admin, agency.connectionId, now)
    const staff = await newStaff(agency.id)
    const [company] = await agency.account.companies()
    if (!company) throw new Error('the account has no companies')
    const client = await addClient(staff.db, agency.id, 'Larkspur Electric')
    await linkCompany(
      staff.db,
      agency.id,
      { connectionId: agency.connectionId, companyId: company.id },
      client.id,
    )
    const existing = await staff.db
      .rpc('client_messages', { client_id: client.id })
      .select('id')
    expect(existing.error).toBeNull()
    expect(existing.data?.length).toBeGreaterThan(0)

    const migration = readFileSync(
      'supabase/migrations/20261205050000_leads.sql',
      'utf8',
    )
    // Restore the immediately preceding schema inside one transaction, retaining the client, link and history.
    const sql = `
    begin;
    drop function if exists public.lead_messages(uuid);
    drop function if exists public.lead_of_message() cascade;
    drop function if exists public.leads_of_link() cascade;
    drop table public.leads cascade;
    alter table public.messages drop column lead_number;
    drop function public.e164(text);
    ${migration}
    select count(*)::int as migrated_lead_count from public.leads where client_id = '${client.id}';
    rollback;
  `
    const result = await ownerSql(sql)
    expect(Number(result.trim())).toBe(9)
  },
  sqlTimeout,
)
