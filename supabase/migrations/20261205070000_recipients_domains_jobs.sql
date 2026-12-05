-- More of a client's setup: who gets its messages, its domains and its jobs system. All of it is a record
-- kept for staff: nothing here sends anything to anyone. Like the rest of a client's setup, these tables
-- are written only by change_client_setup, and Global recipients only by change_global_recipients; both
-- record every change in setup_changes. No role, not even the secret key, may write them another way.

-- Which jobs system the client uses and how its jobs can be read. Its key is kept apart, in jobs_keys,
-- which no staff member can read; jobs_key_set says whether there is one.
alter table public.clients
  add column jobs_system text not null default '' check (jobs_system = trim(jobs_system) and length(jobs_system) <= 200),
  add column jobs_access text not null default '' check (jobs_access in ('', 'api', 'export', 'none')),
  add column jobs_key_set boolean not null default false;

-- A client's jobs system key. Set and replaced through change_client_setup, never read back by staff.
create table public.jobs_keys (
  client_id uuid primary key,
  agency_id uuid not null,
  key text not null check (length(key) between 1 and 2000),
  foreign key (client_id, agency_id) references public.clients (id, agency_id) on delete cascade
);

alter table public.jobs_keys enable row level security;
-- No policy: staff can't read a key, only whether the client has one.
revoke all on public.jobs_keys from public, anon, authenticated;
revoke insert, update, delete, truncate on public.jobs_keys from service_role;

-- Who should get a client's messages and how. With no client, a Global recipient: one who gets every
-- client's messages, unless switched off for a client in global_recipient_offs.
create table public.recipients (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  client_id uuid,
  name text not null check (name = trim(name) and length(name) between 1 and 200),
  channel text not null check (channel in ('email', 'text')),
  -- An email address in lower case, or a number in E.164.
  address text not null check (
    (channel = 'email' and address ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and address = lower(address) and length(address) <= 320)
    or (channel = 'text' and address ~ '^\+[0-9]{8,15}$')
  ),
  -- Which kinds of message they get.
  kinds text[] not null check (
    cardinality(kinds) between 1 and 3 and kinds <@ array['call', 'missed_call', 'text']
  ),
  enabled boolean not null default true,
  unique nulls not distinct (agency_id, client_id, channel, address),
  foreign key (client_id, agency_id) references public.clients (id, agency_id) on delete cascade
);

create index recipients_client on public.recipients (agency_id, client_id);

-- A Global recipient switched off for one client.
create table public.global_recipient_offs (
  recipient_id uuid not null references public.recipients (id) on delete cascade,
  client_id uuid not null,
  agency_id uuid not null,
  primary key (recipient_id, client_id),
  foreign key (client_id, agency_id) references public.clients (id, agency_id) on delete cascade
);

create index global_recipient_offs_client on public.global_recipient_offs (client_id);

-- A client's domain: what it is for, who owns it, who controls its DNS and where its mail is hosted.
create table public.domains (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  name text not null check (name ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and length(name) <= 253),
  role text not null check (role in ('website', 'landing_page', 'redirect', 'email', 'parked')),
  owner text not null default '' check (owner = trim(owner) and length(owner) <= 200),
  dns text not null default '' check (dns = trim(dns) and length(dns) <= 200),
  mail text not null default '' check (mail = trim(mail) and length(mail) <= 200),
  -- A domain is one client's.
  unique (agency_id, name),
  foreign key (client_id, agency_id) references public.clients (id, agency_id) on delete cascade
);

create index domains_client on public.domains (client_id);

alter table public.recipients enable row level security;
alter table public.global_recipient_offs enable row level security;
alter table public.domains enable row level security;

create policy "Staff read their agency's recipients"
  on public.recipients for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's Global recipients switched off"
  on public.global_recipient_offs for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's domains"
  on public.domains for select to authenticated
  using (agency_id = (select public.my_agency_id()));

revoke insert, update, delete, truncate on public.recipients, public.global_recipient_offs, public.domains
  from public, anon, authenticated, service_role;

-- History now holds changes to these too. A change to a Global recipient belongs to no client. `about`
-- names the recipient or domain a change is about, as it was named then; `about_id` is its id. A change
-- with no `before` added something; one with no `after` removed it.
alter table public.setup_changes
  alter column client_id drop not null,
  alter column after drop not null,
  add column about_id uuid,
  add column about text,
  drop constraint setup_changes_field_check,
  add constraint setup_changes_field_check check (field in (
    'name', 'active', 'trade', 'service_area', 'sites', 'owner_name', 'shown_where', 'rings_to',
    'recipient', 'recipient_name', 'recipient_channel', 'recipient_address', 'recipient_kinds', 'recipient_enabled',
    'global_recipient_enabled',
    'domain', 'domain_name', 'domain_role', 'domain_owner', 'domain_dns', 'domain_mail',
    'jobs_system', 'jobs_access', 'jobs_key'
  )),
  add constraint setup_changes_before_or_after check (before is not null or after is not null),
  add constraint setup_changes_client check (client_id is not null or field like 'recipient%');

create index setup_changes_global on public.setup_changes (agency_id, at desc, id desc) where client_id is null;

-- Records one change. Called only by the setup's writers.
create function public.record_setup_change(
  agency uuid, client uuid, at timestamptz, who uuid, who_email text, field text,
  about_id uuid, about text, before jsonb, after jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.setup_changes (agency_id, client_id, at, by_user_id, by_email, field, about_id, about, before, after)
  values (agency, client, at, who, who_email, field, about_id, about, before, after);
$$;

revoke execute on function public.record_setup_change(uuid, uuid, timestamptz, uuid, text, text, uuid, text, jsonb, jsonb)
  from public, anon, authenticated, service_role;

-- A recipient as History names it when they are added or removed.
create function public.recipient_summary(r public.recipients)
returns text
language sql
immutable
set search_path = ''
as $$
  select format('%s, %s %s', r.name, r.channel, r.address);
$$;

revoke execute on function public.recipient_summary(public.recipients) from public, anon, authenticated, service_role;

-- A domain as History keeps it when it is added or removed: every setting it has, so a removal keeps
-- what it was.
create function public.domain_summary(d public.domains)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('name', d.name, 'role', d.role, 'owner', d.owner, 'dns', d.dns, 'mail', d.mail);
$$;

revoke execute on function public.domain_summary(public.domains) from public, anon, authenticated, service_role;

-- Applies `items` to the recipients of `client`, or to the agency's Global recipients when `client` is
-- null. Each item is one of:
--   { name, channel, address, kinds, enabled? }  adds one
--   { id, remove: true }                          removes one
--   { id, name?, channel?, address?, kinds?, enabled? }  changes one
create function public.apply_recipient_changes(
  agency uuid, client uuid, items jsonb, at timestamptz, who uuid, who_email text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  item jsonb;
  key text;
  was public.recipients;
  now_is public.recipients;
begin
  if items is null then
    return;
  end if;
  if jsonb_typeof(items) is distinct from 'array' then
    raise exception 'recipients must be a list' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    if jsonb_typeof(item) is distinct from 'object'
      or exists (select 1 from jsonb_object_keys(item) k
        where k not in ('id', 'remove', 'name', 'channel', 'address', 'kinds', 'enabled'))
      or (item ? 'id' and jsonb_typeof(item -> 'id') is distinct from 'string')
      or (item ? 'remove' and (item -> 'remove') is distinct from 'true'::jsonb)
      or exists (select 1 from unnest(array['name', 'channel', 'address']) k
        where item ? k and jsonb_typeof(item -> k) is distinct from 'string')
      or (item ? 'enabled' and jsonb_typeof(item -> 'enabled') is distinct from 'boolean')
      or (item ? 'kinds' and (jsonb_typeof(item -> 'kinds') is distinct from 'array'
        or exists (select 1 from jsonb_array_elements(item -> 'kinds') e where jsonb_typeof(e) is distinct from 'string')))
    then
      raise exception 'a recipient''s change must be an addition, a removal by id, or changes to one by id' using errcode = '22023';
    end if;

    begin
      if not item ? 'id' then
        if item ? 'remove' or not (item ? 'name' and item ? 'channel' and item ? 'address' and item ? 'kinds') then
          perform public.refuse_setup_change('A new recipient needs a name, how to reach them and which messages they get.');
        end if;
        insert into public.recipients (agency_id, client_id, name, channel, address, kinds, enabled)
        values (
          agency, client, item ->> 'name', item ->> 'channel', item ->> 'address',
          array(select jsonb_array_elements_text(item -> 'kinds')),
          coalesce((item ->> 'enabled')::boolean, true)
        )
        returning * into now_is;
        perform public.record_setup_change(agency, client, at, who, who_email, 'recipient', now_is.id, null,
          null, to_jsonb(public.recipient_summary(now_is)));
        continue;
      end if;

      select * into was from public.recipients r
      where r.id = (item ->> 'id')::uuid and r.agency_id = agency and r.client_id is not distinct from client
      for update;
      if not found then
        perform public.refuse_setup_change('That recipient isn’t here any more.');
      end if;

      if item ? 'remove' then
        delete from public.recipients r where r.id = was.id;
        perform public.record_setup_change(agency, client, at, who, who_email, 'recipient', was.id, null,
          to_jsonb(public.recipient_summary(was)), null);
        continue;
      end if;

      update public.recipients r set
        name = coalesce(item ->> 'name', r.name),
        channel = coalesce(item ->> 'channel', r.channel),
        address = coalesce(item ->> 'address', r.address),
        kinds = case when item ? 'kinds' then array(select jsonb_array_elements_text(item -> 'kinds')) else r.kinds end,
        enabled = coalesce((item ->> 'enabled')::boolean, r.enabled)
      where r.id = was.id
      returning * into now_is;
      for key in select unnest(array['name', 'channel', 'address', 'kinds', 'enabled']) loop
        if (to_jsonb(was) -> key) is distinct from (to_jsonb(now_is) -> key) then
          perform public.record_setup_change(agency, client, at, who, who_email, 'recipient_' || key, now_is.id,
            now_is.name, to_jsonb(was) -> key, to_jsonb(now_is) -> key);
        end if;
      end loop;
    exception
      when unique_violation then
        perform public.refuse_setup_change(format('%s already gets these messages by %s.', item ->> 'address', item ->> 'channel'));
      when check_violation then
        perform public.refuse_setup_change('A recipient needs a name, an email address for email or a phone number for text, and at least one kind of message.');
    end;
  end loop;
end
$$;

revoke execute on function public.apply_recipient_changes(uuid, uuid, jsonb, timestamptz, uuid, text)
  from public, anon, authenticated, service_role;

-- Applies `items` to the domains of `client`. Each item is one of:
--   { name, role, owner?, dns?, mail? }  adds one
--   { id, remove: true }                 removes one
--   { id, name?, role?, owner?, dns?, mail? }  changes one
create function public.apply_domain_changes(
  agency uuid, client uuid, items jsonb, at timestamptz, who uuid, who_email text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  item jsonb;
  key text;
  was public.domains;
  now_is public.domains;
begin
  if items is null then
    return;
  end if;
  if jsonb_typeof(items) is distinct from 'array' then
    raise exception 'domains must be a list' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    if jsonb_typeof(item) is distinct from 'object'
      or exists (select 1 from jsonb_object_keys(item) k
        where k not in ('id', 'remove', 'name', 'role', 'owner', 'dns', 'mail'))
      or (item ? 'id' and jsonb_typeof(item -> 'id') is distinct from 'string')
      or (item ? 'remove' and (item -> 'remove') is distinct from 'true'::jsonb)
      or exists (select 1 from unnest(array['name', 'role', 'owner', 'dns', 'mail']) k
        where item ? k and jsonb_typeof(item -> k) is distinct from 'string')
    then
      raise exception 'a domain''s change must be an addition, a removal by id, or changes to one by id' using errcode = '22023';
    end if;

    begin
      if not item ? 'id' then
        if item ? 'remove' or not (item ? 'name' and item ? 'role') then
          perform public.refuse_setup_change('A new domain needs its name and what it is for.');
        end if;
        insert into public.domains (agency_id, client_id, name, role, owner, dns, mail)
        values (
          agency, client, item ->> 'name', item ->> 'role',
          coalesce(item ->> 'owner', ''), coalesce(item ->> 'dns', ''), coalesce(item ->> 'mail', '')
        )
        returning * into now_is;
        perform public.record_setup_change(agency, client, at, who, who_email, 'domain', now_is.id, null,
          null, public.domain_summary(now_is));
        continue;
      end if;

      select * into was from public.domains d
      where d.id = (item ->> 'id')::uuid and d.agency_id = agency and d.client_id = client
      for update;
      if not found then
        perform public.refuse_setup_change('That domain isn’t here any more.');
      end if;

      if item ? 'remove' then
        delete from public.domains d where d.id = was.id;
        perform public.record_setup_change(agency, client, at, who, who_email, 'domain', was.id, null,
          public.domain_summary(was), null);
        continue;
      end if;

      update public.domains d set
        name = coalesce(item ->> 'name', d.name),
        role = coalesce(item ->> 'role', d.role),
        owner = coalesce(item ->> 'owner', d.owner),
        dns = coalesce(item ->> 'dns', d.dns),
        mail = coalesce(item ->> 'mail', d.mail)
      where d.id = was.id
      returning * into now_is;
      for key in select unnest(array['name', 'role', 'owner', 'dns', 'mail']) loop
        if (to_jsonb(was) -> key) is distinct from (to_jsonb(now_is) -> key) then
          perform public.record_setup_change(agency, client, at, who, who_email, 'domain_' || key, now_is.id,
            now_is.name, to_jsonb(was) -> key, to_jsonb(now_is) -> key);
        end if;
      end loop;
    exception
      when unique_violation then
        perform public.refuse_setup_change(format('%s is already a domain of one of this agency’s clients.', item ->> 'name'));
      when check_violation then
        perform public.refuse_setup_change('A domain needs a name such as example.com and what it is for.');
    end;
  end loop;
end
$$;

revoke execute on function public.apply_domain_changes(uuid, uuid, jsonb, timestamptz, uuid, text)
  from public, anon, authenticated, service_role;

-- The one writer of a client's setup, now with its recipients, its Global recipients switched off, its
-- domains and its jobs system. Applies `changes` to the client `client_id` of the signed-in staff
-- member's agency, or adds a client when `client_id` is left out, and records every value it changes in
-- setup_changes as made at `at`. Returns the client's id. `changes` holds any of:
--   name, trade, service_area, owner_name, jobs_system, jobs_access: text; active: boolean; sites: [text]
--   numbers: [{ connection_id, number, shown_where?: [text], rings_to?: text }]
--   recipients: as apply_recipient_changes takes them
--   global_recipients: [{ recipient_id, enabled }], whether a Global recipient gets this client's messages
--   domains: as apply_domain_changes takes them
--   jobs_key: text, the jobs system's key, which replaces any it had
-- A number must be one the call tracker lists for a company linked to the client.
create or replace function public.change_client_setup(changes jsonb, at timestamptz, client_id uuid default null)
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
  global public.recipients;
  was_on boolean;
  old_key text;
begin
  if agency is null or who is null then
    raise exception 'only staff change a client''s setup' using errcode = '42501';
  end if;
  select u.email::text into who_email from auth.users u where u.id = who;
  if jsonb_typeof(changes) is distinct from 'object' then
    raise exception 'changes must be an object' using errcode = '22023';
  end if;

  details := changes - 'numbers' - 'recipients' - 'global_recipients' - 'domains' - 'jobs_key';
  for key in select jsonb_object_keys(details) loop
    if key in ('name', 'trade', 'service_area', 'owner_name', 'jobs_system', 'jobs_access') then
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
    jobs_system = coalesce(details ->> 'jobs_system', c.jobs_system),
    jobs_access = coalesce(details ->> 'jobs_access', c.jobs_access),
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

  perform public.apply_recipient_changes(agency, target.id, changes -> 'recipients', change_client_setup.at, who, who_email);

  if changes ? 'global_recipients' and jsonb_typeof(changes -> 'global_recipients') is distinct from 'array' then
    raise exception 'global_recipients must be a list' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(coalesce(changes -> 'global_recipients', '[]'::jsonb)) loop
    if jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item -> 'recipient_id') is distinct from 'string'
      or jsonb_typeof(item -> 'enabled') is distinct from 'boolean'
      or exists (select 1 from jsonb_object_keys(item) k where k not in ('recipient_id', 'enabled')) then
      raise exception 'a Global recipient''s change must name its recipient_id and whether it is enabled' using errcode = '22023';
    end if;
    select * into global from public.recipients r
    where r.id = (item ->> 'recipient_id')::uuid and r.agency_id = agency and r.client_id is null
    for update;
    if not found then
      perform public.refuse_setup_change('That Global recipient isn’t here any more.');
    end if;
    was_on := not exists (
      select 1 from public.global_recipient_offs o where o.recipient_id = global.id and o.client_id = target.id
    );
    if was_on is distinct from (item ->> 'enabled')::boolean then
      if was_on then
        insert into public.global_recipient_offs (recipient_id, client_id, agency_id) values (global.id, target.id, agency);
      else
        delete from public.global_recipient_offs o where o.recipient_id = global.id and o.client_id = target.id;
      end if;
      perform public.record_setup_change(agency, target.id, change_client_setup.at, who, who_email,
        'global_recipient_enabled', global.id, global.name, to_jsonb(was_on), item -> 'enabled');
    end if;
  end loop;

  perform public.apply_domain_changes(agency, target.id, changes -> 'domains', change_client_setup.at, who, who_email);

  if changes ? 'jobs_key' then
    if jsonb_typeof(changes -> 'jobs_key') is distinct from 'string' or length(changes ->> 'jobs_key') = 0 then
      raise exception 'jobs_key must be text' using errcode = '22023';
    end if;
    select k.key into old_key from public.jobs_keys k where k.client_id = target.id for update;
    if old_key is distinct from changes ->> 'jobs_key' then
      insert into public.jobs_keys as k (client_id, agency_id, key)
      values (target.id, agency, changes ->> 'jobs_key')
      on conflict on constraint jobs_keys_pkey do update set key = excluded.key;
      update public.clients c set jobs_key_set = true where c.id = target.id;
      -- The key itself is never recorded: only that one was set or replaced.
      perform public.record_setup_change(agency, target.id, change_client_setup.at, who, who_email, 'jobs_key', null, null,
        case when old_key is null then null else '"set"'::jsonb end,
        case when old_key is null then '"set"'::jsonb else '"replaced"'::jsonb end);
    end if;
  end if;

  return target.id;
end
$$;

-- The one writer of an agency's Global recipients: recipients who get every client's messages. Applies
-- `changes`, { recipients: as apply_recipient_changes takes them }, to the signed-in staff member's agency
-- and records every value it changes in setup_changes, with no client, as made at `at`.
create function public.change_global_recipients(changes jsonb, at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  agency uuid := public.my_agency_id();
  who uuid := (select auth.uid());
  who_email text;
begin
  if agency is null or who is null then
    raise exception 'only staff change Global recipients' using errcode = '42501';
  end if;
  select u.email::text into who_email from auth.users u where u.id = who;
  if jsonb_typeof(changes) is distinct from 'object'
    or exists (select 1 from jsonb_object_keys(changes) k where k <> 'recipients') then
    raise exception 'changes must be an object holding recipients' using errcode = '22023';
  end if;
  perform public.apply_recipient_changes(agency, null, changes -> 'recipients', at, who, who_email);
end
$$;

revoke execute on function public.change_global_recipients(jsonb, timestamptz) from public, anon, service_role;
grant execute on function public.change_global_recipients(jsonb, timestamptz) to authenticated;
