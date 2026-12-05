-- A client's setup: its business details, and for each tracking number of its companies where it is shown
-- and which number it rings, with a history of every change. One function, change_client_setup, writes
-- these tables and records each change it makes in setup_changes: who, when, the value before and after.
-- No role, not even the secret key, may write them any other way.

-- Whether the call tracker says a number still rings through. Listings from before it said so list every
-- number active.
alter table public.tracking_numbers add column active boolean not null default true;

alter table public.clients
  add column trade text not null default '' check (trade = trim(trade) and length(trade) <= 200),
  add column service_area text not null default '' check (service_area = trim(service_area) and length(service_area) <= 500),
  -- The client's websites, in the order staff list them.
  add column sites text[] not null default '{}' check (cardinality(sites) <= 50 and array_position(sites, null) is null),
  add column owner_name text not null default '' check (owner_name = trim(owner_name) and length(owner_name) <= 200);

-- Where a tracking number is shown and which number it rings, typed by staff. Kept apart from
-- tracking_numbers, which is derived and rebuilt from deliveries, so a rebuild never loses what was typed.
-- The numbers themselves come only from the call tracker.
create table public.number_setups (
  agency_id uuid not null,
  connection_id uuid not null,
  -- The number as the call tracker writes it, as tracking_numbers holds it.
  number text not null,
  -- Each place the number is shown, such as a website or a van. A number shown in more than one place
  -- can't tell which of them a call came from.
  shown_where text[] not null default '{}' check (cardinality(shown_where) <= 50 and array_position(shown_where, null) is null),
  rings_to text not null default '' check (rings_to = trim(rings_to) and length(rings_to) <= 100),
  primary key (connection_id, number),
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id)
);

create index number_setups_agency_id on public.number_setups (agency_id);

-- Every change to a client's setup, as change_client_setup made it.
create table public.setup_changes (
  id bigint generated always as identity primary key,
  agency_id uuid not null,
  client_id uuid not null,
  at timestamptz not null,
  -- Who made it, with their email as it was then, so the history outlasts their staff membership.
  by_user_id uuid not null,
  by_email text not null,
  field text not null check (field in ('name', 'active', 'trade', 'service_area', 'sites', 'owner_name', 'shown_where', 'rings_to')),
  -- The tracking number a change of shown_where or rings_to is about; null for a business detail.
  connection_id uuid,
  number text,
  -- Null when the client was added.
  before jsonb,
  after jsonb not null,
  check ((number is null) = (field not in ('shown_where', 'rings_to'))),
  check ((connection_id is null) = (number is null)),
  foreign key (client_id, agency_id) references public.clients (id, agency_id) on delete cascade
);

create index setup_changes_client on public.setup_changes (client_id, at desc, id desc);

alter table public.number_setups enable row level security;
alter table public.setup_changes enable row level security;

create policy "Staff read their agency's number setups"
  on public.number_setups for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's setup history"
  on public.setup_changes for select to authenticated
  using (agency_id = (select public.my_agency_id()));

-- Clients are added, renamed and marked inactive only through change_client_setup now.
drop policy "Staff add clients to their agency" on public.clients;
drop policy "Staff rename and deactivate their agency's clients" on public.clients;

revoke insert, update, delete, truncate on public.clients, public.number_setups, public.setup_changes
  from public, anon, authenticated, service_role;

-- Refuses a change with a reason meant for the staff member who tried it.
create function public.refuse_setup_change(reason text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', reason using errcode = 'P0001', hint = 'refused';
end
$$;

revoke execute on function public.refuse_setup_change(text) from public, anon, authenticated, service_role;

-- The one writer of a client's setup. Applies `changes` to the client `client_id` of the signed-in staff
-- member's agency, or adds a client when `client_id` is left out, and records every value it changes in
-- setup_changes as made at `at`. Returns the client's id. `changes` holds any of:
--   name, trade, service_area, owner_name: text; active: boolean; sites: [text]
--   numbers: [{ connection_id, number, shown_where?: [text], rings_to?: text }]
-- A number must be one the call tracker lists for a company linked to the client.
create function public.change_client_setup(changes jsonb, at timestamptz, client_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  agency uuid := public.my_agency_id();
  who uuid := (select auth.uid());
  who_email text;
  target public.clients;
  details jsonb;
  key text;
  item jsonb;
  setup public.number_setups;
  had jsonb;
  connection uuid;
  tracking text;
begin
  if agency is null or who is null then
    raise exception 'only staff change a client''s setup' using errcode = '42501';
  end if;
  select u.email::text into who_email from auth.users u where u.id = who;
  if jsonb_typeof(changes) is distinct from 'object' then
    raise exception 'changes must be an object' using errcode = '22023';
  end if;

  details := changes - 'numbers';
  for key in select jsonb_object_keys(details) loop
    if key in ('name', 'trade', 'service_area', 'owner_name') then
      if jsonb_typeof(details -> key) is distinct from 'string' then
        raise exception '% must be text', key using errcode = '22023';
      end if;
    elsif key = 'active' then
      if jsonb_typeof(details -> key) is distinct from 'boolean' then
        raise exception 'active must be true or false' using errcode = '22023';
      end if;
    elsif key = 'sites' then
      if jsonb_typeof(details -> key) is distinct from 'array'
        or exists (select 1 from jsonb_array_elements(details -> key) e where jsonb_typeof(e) is distinct from 'string') then
        raise exception 'sites must be a list of text' using errcode = '22023';
      end if;
    else
      raise exception 'a client''s setup has no %', key using errcode = '22023';
    end if;
  end loop;

  if change_client_setup.client_id is null then
    if not details ? 'name' then
      perform public.refuse_setup_change('A client needs a name.');
    end if;
    insert into public.clients (agency_id, name)
    values (agency, details ->> 'name')
    returning * into target;
    insert into public.setup_changes (agency_id, client_id, at, by_user_id, by_email, field, before, after)
    values (agency, target.id, change_client_setup.at, who, who_email, 'name', null, details -> 'name');
    details := details - 'name';
  else
    select * into target from public.clients c
    where c.id = change_client_setup.client_id and c.agency_id = agency
    for update;
    if not found then
      perform public.refuse_setup_change('That client is not this agency’s.');
    end if;
  end if;

  for key in select jsonb_object_keys(details) loop
    if (to_jsonb(target) -> key) is distinct from (details -> key) then
      insert into public.setup_changes (agency_id, client_id, at, by_user_id, by_email, field, before, after)
      values (agency, target.id, change_client_setup.at, who, who_email, key, to_jsonb(target) -> key, details -> key);
    end if;
  end loop;

  update public.clients c set
    name = coalesce(details ->> 'name', c.name),
    active = coalesce((details ->> 'active')::boolean, c.active),
    trade = coalesce(details ->> 'trade', c.trade),
    service_area = coalesce(details ->> 'service_area', c.service_area),
    owner_name = coalesce(details ->> 'owner_name', c.owner_name),
    sites = case when details ? 'sites'
      then array(select jsonb_array_elements_text(details -> 'sites'))
      else c.sites end
  where c.id = target.id;

  if changes ? 'numbers' and jsonb_typeof(changes -> 'numbers') is distinct from 'array' then
    raise exception 'numbers must be a list' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(coalesce(changes -> 'numbers', '[]'::jsonb)) loop
    if jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item -> 'connection_id') is distinct from 'string'
      or jsonb_typeof(item -> 'number') is distinct from 'string'
      or (item ? 'shown_where' and (jsonb_typeof(item -> 'shown_where') is distinct from 'array'
        or exists (select 1 from jsonb_array_elements(item -> 'shown_where') e where jsonb_typeof(e) is distinct from 'string')))
      or (item ? 'rings_to' and jsonb_typeof(item -> 'rings_to') is distinct from 'string')
      or exists (select 1 from jsonb_object_keys(item) k where k not in ('connection_id', 'number', 'shown_where', 'rings_to')) then
      raise exception 'a number''s change must name its connection_id and number, with shown_where as a list of text and rings_to as text' using errcode = '22023';
    end if;
    connection := (item ->> 'connection_id')::uuid;
    tracking := item ->> 'number';
    if not exists (
      select 1 from public.tracking_numbers t
      join public.company_links l on l.connection_id = t.connection_id and l.company_id = t.company_id
      where t.connection_id = connection and t.number = tracking and l.client_id = target.id
    ) then
      perform public.refuse_setup_change(format('The call tracker lists no number %s for this client.', tracking));
    end if;
    select * into setup from public.number_setups s
    where s.connection_id = connection and s.number = tracking
    for update;
    for key in select k from jsonb_object_keys(item) k where k in ('shown_where', 'rings_to') loop
      -- A number nothing was typed about yet holds the columns' defaults.
      had := case when setup.connection_id is null
        then case key when 'shown_where' then '[]'::jsonb else '""'::jsonb end
        else to_jsonb(setup) -> key end;
      if had is distinct from (item -> key) then
        insert into public.setup_changes (agency_id, client_id, at, by_user_id, by_email, field, connection_id, number, before, after)
        values (agency, target.id, change_client_setup.at, who, who_email, key, connection, tracking, had, item -> key);
      end if;
    end loop;
    insert into public.number_setups as s (agency_id, connection_id, number, shown_where, rings_to)
    values (
      agency, connection, tracking,
      coalesce(array(select jsonb_array_elements_text(item -> 'shown_where')), '{}'),
      coalesce(item ->> 'rings_to', '')
    )
    on conflict (connection_id, number) do update set
      shown_where = case when item ? 'shown_where' then excluded.shown_where else s.shown_where end,
      rings_to = case when item ? 'rings_to' then excluded.rings_to else s.rings_to end;
  end loop;

  return target.id;
end
$$;

revoke execute on function public.change_client_setup(jsonb, timestamptz, uuid) from public, anon, service_role;
grant execute on function public.change_client_setup(jsonb, timestamptz, uuid) to authenticated;
