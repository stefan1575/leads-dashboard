-- Health: for each call tracker connection, the state of each part between the call tracker and the app,
-- as the latest check found it, and every change of a part's status. Only record_health writes them, and
-- only the secret key may call it: the scheduled read and Check now run the checks. Staff read their own
-- agency's.

create type public.health_part as enum (
  'reach', 'api_key', 'rate_limit', 'scheduled_read', 'recordings', 'webhook', 'refused'
);
create type public.health_status as enum ('ok', 'failing', 'not_reached');

-- A webhook delivery's `about` names the call it carries, when its body names one, so a check can tell
-- which calls came by webhook.
comment on column public.deliveries.about is
  'The call tracker''s id of the call a recording or a webhook is about; null for the rest.';

create table public.health (
  connection_id uuid not null,
  agency_id uuid not null,
  part public.health_part not null,
  status public.health_status not null,
  -- The call tracker's own message, or the app's, with secrets masked.
  message text,
  checked_at timestamptz not null,
  -- When the part was first checked: a check compares what came after it, such as calls that should have
  -- come by webhook, and not what was there before.
  first_checked_at timestamptz not null,
  -- When the part started failing; null unless it is failing.
  failing_since timestamptz,
  primary key (connection_id, part),
  check ((status = 'failing') = (failing_since is not null)),
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id) on delete cascade
);

create index health_agency on public.health (agency_id);

create table public.health_changes (
  id bigint generated always as identity primary key,
  connection_id uuid not null,
  agency_id uuid not null,
  part public.health_part not null,
  at timestamptz not null,
  -- null for a part's first check.
  from_status public.health_status,
  to_status public.health_status not null,
  message text,
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id) on delete cascade
);

create index health_changes_agency_newest on public.health_changes (agency_id, at desc, id desc);

alter table public.health enable row level security;
alter table public.health_changes enable row level security;

create policy "Staff read their agency's health"
  on public.health for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's health changes"
  on public.health_changes for select to authenticated
  using (agency_id = (select public.my_agency_id()));

revoke insert, update, delete, truncate on public.health from public, anon, authenticated, service_role;
revoke insert, update, delete, truncate on public.health_changes from public, anon, authenticated, service_role;

-- Records one check of a connection at p_checked_at. p_findings is a list of
-- { part, status, message, keep }: a finding with keep true leaves a part as the last check that reached
-- it found it, as when a check had nothing to try for it; so a part that was not reached in between goes
-- back to what it was before, a failure included, with its first message and since when. A part whose
-- status differs from before gets a row in health_changes. Checks of one connection are recorded one at a time, so no change is logged twice.
create function public.record_health(p_connection_id uuid, p_checked_at timestamptz, p_findings jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agency_id uuid;
  v_finding jsonb;
  v_part public.health_part;
  v_status public.health_status;
  v_message text;
  v_before public.health%rowtype;
  v_existed boolean;
  v_reached public.health_changes%rowtype;
  v_failing_since timestamptz;
begin
  select agency_id into v_agency_id
  from public.call_tracker_connections
  where id = p_connection_id
  for update;
  if v_agency_id is null then
    raise exception 'no connection %', p_connection_id using errcode = 'no_data_found';
  end if;
  for v_finding in select * from jsonb_array_elements(p_findings) loop
    v_part := (v_finding ->> 'part')::public.health_part;
    v_status := (v_finding ->> 'status')::public.health_status;
    v_message := v_finding ->> 'message';
    select * into v_before from public.health where connection_id = p_connection_id and part = v_part;
    v_existed := found;
    v_failing_since := case when v_existed and v_before.status = 'failing' then v_before.failing_since else p_checked_at end;
    if v_existed and coalesce((v_finding ->> 'keep')::boolean, false) then
      if v_before.status <> 'not_reached' then
        continue;
      end if;
      -- Not reached since: back to the last status a check that reached it found.
      select * into v_reached from public.health_changes
      where connection_id = p_connection_id and part = v_part and to_status <> 'not_reached'
      order by at desc, id desc
      limit 1;
      if found then
        v_status := v_reached.to_status;
        v_message := v_reached.message;
        v_failing_since := v_reached.at;
      end if;
    end if;
    if not v_existed or v_before.status <> v_status then
      insert into public.health_changes (connection_id, agency_id, part, at, from_status, to_status, message)
      values (p_connection_id, v_agency_id, v_part, p_checked_at, v_before.status, v_status, v_message);
    end if;
    insert into public.health (connection_id, agency_id, part, status, message, checked_at, first_checked_at, failing_since)
    values (
      p_connection_id, v_agency_id, v_part, v_status, v_message, p_checked_at, p_checked_at,
      case when v_status = 'failing' then v_failing_since end
    )
    on conflict (connection_id, part) do update set
      status = excluded.status,
      message = excluded.message,
      checked_at = excluded.checked_at,
      failing_since = excluded.failing_since;
  end loop;
end
$$;

revoke execute on function public.record_health(uuid, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.record_health(uuid, timestamptz, jsonb) to service_role;
