-- A client's Leads: one per person, a person being a client and a phone number in one normal form
-- (E.164). The database holds that pair as unique, and a Message joins a Lead by that pair and nothing
-- else. Leads are made as Messages arrive and as companies are linked, so nothing else writes them.

-- A phone number in E.164: a plus and its digits. A number written without a country code is taken as a
-- North American one, as the call tracker's numbers are. A number with no digits at all is kept as it is.
create function public.e164(number text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when digits = '' then trim(number)
    when ltrim(number) like '+%' then '+' || digits
    when length(digits) = 10 then '+1' || digits
    when length(digits) = 11 and digits like '1%' then '+' || digits
    else '+' || digits
  end
  from (select pg_catalog.regexp_replace(number, '[^0-9]', '', 'g') as digits) as written
$$;

-- The person a Message is with, in the form a Lead holds.
alter table public.messages
  add column lead_number text generated always as (public.e164(customer_number)) stored not null;

create index messages_lead on public.messages (connection_id, company_id, lead_number);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  -- The person's number in E.164.
  number text not null,
  unique (client_id, number),
  foreign key (client_id, agency_id) references public.clients (id, agency_id) on delete cascade
);

create index leads_agency_id on public.leads (agency_id);

alter table public.leads enable row level security;

create policy "Staff read their agency's leads"
  on public.leads for select to authenticated
  using (agency_id = (select public.my_agency_id()));

-- A Message makes the Lead of its company's client and its person, if there isn't one yet. Runs as the
-- table's owner so the intake and staff need no right to write Leads; it writes only the agency the
-- link already names.
create function public.lead_of_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.leads (agency_id, client_id, number)
  select l.agency_id, l.client_id, new.lead_number
  from public.company_links l
  where l.connection_id = new.connection_id and l.company_id = new.company_id
  on conflict (client_id, number) do nothing;
  return null;
end
$$;

create trigger messages_make_leads
  after insert or update of company_id, customer_number on public.messages
  for each row execute function public.lead_of_message();

-- Linking a company to a client makes a Lead for each person its Messages are with.
create function public.leads_of_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.leads (agency_id, client_id, number)
  select distinct new.agency_id, new.client_id, m.lead_number
  from public.messages m
  where m.connection_id = new.connection_id and m.company_id = new.company_id
  on conflict (client_id, number) do nothing;
  return null;
end
$$;

create trigger company_links_make_leads
  after insert or update of client_id, company_id on public.company_links
  for each row execute function public.leads_of_link();

-- The Leads of the Messages and links already here when this runs, as the triggers would have made them.
insert into public.leads (agency_id, client_id, number)
select distinct l.agency_id, l.client_id, m.lead_number
from public.company_links l
join public.messages m on m.connection_id = l.connection_id and m.company_id = l.company_id
on conflict (client_id, number) do nothing;

revoke execute on function public.lead_of_message() from public, anon, authenticated;
revoke execute on function public.leads_of_link() from public, anon, authenticated;

-- A Lead's Messages: those of its client's companies with its person, oldest first. Runs as the caller.
create function public.lead_messages(lead_id uuid)
returns setof public.messages
language sql
stable
set search_path = ''
as $$
  select m.* from public.leads ld
  join public.company_links l on l.client_id = ld.client_id
  join public.messages m
    on m.connection_id = l.connection_id and m.company_id = l.company_id and m.lead_number = ld.number
  where ld.id = lead_messages.lead_id
  order by m.at, m.id
$$;

revoke execute on function public.lead_messages(uuid) from public, anon;
grant execute on function public.lead_messages(uuid) to authenticated, service_role;
