-- An agency's clients; the call tracker's companies, derived from what it lists; and which client each
-- company is linked to. A Message's client is its company's client, so Unassigned is the Messages whose
-- company has no client: a query, not a copy, and linking or unlinking moves no row.

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  name text not null check (name = trim(name) and length(name) between 1 and 200),
  active boolean not null default true,
  unique (id, agency_id)
);

-- Two clients of one agency never share a name, however it is capitalised, so the switcher can't show two alike.
create unique index clients_agency_name on public.clients (agency_id, lower(name));

-- A company as the call tracker's latest accepted listing names it. Derived from deliveries and rebuilt
-- with the Messages.
create table public.companies (
  agency_id uuid not null,
  connection_id uuid not null,
  -- The call tracker's own id for the company.
  tracker_id text not null,
  name text not null,
  delivery_id bigint not null references public.deliveries (id),
  primary key (connection_id, tracker_id),
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id)
);

create index companies_agency_id on public.companies (agency_id);

-- Which client a call tracker company belongs to: at most one, since the company is the key. Staff set
-- it, and it is kept apart from companies so a rebuild of what is derived never loses a link.
create table public.company_links (
  agency_id uuid not null,
  connection_id uuid not null,
  company_id text not null,
  client_id uuid not null,
  primary key (connection_id, company_id),
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id),
  foreign key (client_id, agency_id) references public.clients (id, agency_id)
);

create index company_links_client_id on public.company_links (client_id);
create index messages_company on public.messages (connection_id, company_id, at desc);

alter table public.clients enable row level security;
alter table public.companies enable row level security;
alter table public.company_links enable row level security;

create policy "Staff read their agency's clients"
  on public.clients for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff add clients to their agency"
  on public.clients for insert to authenticated
  with check (agency_id = (select public.my_agency_id()));

create policy "Staff rename and deactivate their agency's clients"
  on public.clients for update to authenticated
  using (agency_id = (select public.my_agency_id()))
  with check (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's companies"
  on public.companies for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's company links"
  on public.company_links for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff link their agency's companies"
  on public.company_links for insert to authenticated
  with check (agency_id = (select public.my_agency_id()));

create policy "Staff relink their agency's companies"
  on public.company_links for update to authenticated
  using (agency_id = (select public.my_agency_id()))
  with check (agency_id = (select public.my_agency_id()));

create policy "Staff unlink their agency's companies"
  on public.company_links for delete to authenticated
  using (agency_id = (select public.my_agency_id()));

-- How many calls and texts each company has, for every company seen in a Message. Runs as the caller, so
-- row level security counts only their agency's.
create function public.company_message_counts()
returns table (connection_id uuid, company_id text, calls bigint, texts bigint)
language sql
stable
set search_path = ''
as $$
  select m.connection_id, m.company_id,
    count(*) filter (where m.kind = 'call'),
    count(*) filter (where m.kind = 'text')
  from public.messages m
  group by m.connection_id, m.company_id
$$;

-- The Messages whose company has no client, newest first. Runs as the caller.
create function public.unassigned_messages()
returns setof public.messages
language sql
stable
set search_path = ''
as $$
  select m.* from public.messages m
  where not exists (
    select 1 from public.company_links l
    where l.connection_id = m.connection_id and l.company_id = m.company_id
  )
  order by m.at desc, m.id
$$;

-- A client's Messages: those of every company linked to it, newest first. Runs as the caller.
create function public.client_messages(client_id uuid)
returns setof public.messages
language sql
stable
set search_path = ''
as $$
  select m.* from public.company_links l
  join public.messages m on m.connection_id = l.connection_id and m.company_id = l.company_id
  where l.client_id = client_messages.client_id
  order by m.at desc, m.id
$$;

revoke execute on function public.company_message_counts() from public, anon;
revoke execute on function public.unassigned_messages() from public, anon;
revoke execute on function public.client_messages(uuid) from public, anon;
grant execute on function public.company_message_counts() to authenticated, service_role;
grant execute on function public.unassigned_messages() to authenticated, service_role;
grant execute on function public.client_messages(uuid) to authenticated, service_role;
