-- Agencies, their staff and call tracker connections; every delivery from a call tracker, kept as received;
-- and the Messages derived from them. Every row belongs to an agency, and staff see only their own agency's rows.

create type public.channel as enum ('webhook', 'api');
create type public.delivery_kind as enum ('call.completed', 'calls', 'texts', 'companies', 'numbers', 'recording');
create type public.message_kind as enum ('call', 'text');
create type public.direction as enum ('inbound', 'outbound');
create type public.call_status as enum ('answered', 'missed');

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200)
);

-- A staff member is a Supabase Auth user who belongs to one agency.
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade
);

create index staff_agency_id on public.staff (agency_id);

-- The agency the signed-in user is staff of, or null. Security definer so policies can read staff
-- without each policy depending on the staff table's own policy.
create function public.my_agency_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select agency_id from public.staff where user_id = (select auth.uid())
$$;

revoke execute on function public.my_agency_id() from public, anon;
grant execute on function public.my_agency_id() to authenticated, service_role;

-- How the app reaches one call tracker account. Only the webhook and the scheduled read use it,
-- through the secret key, so staff have no policy on it and never see its keys.
create table public.call_tracker_connections (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  api_url text not null check (api_url ~ '^https?://'),
  api_key text not null check (api_key <> ''),
  webhook_secret text not null check (webhook_secret <> ''),
  unique (id, agency_id)
);

create index call_tracker_connections_agency_id on public.call_tracker_connections (agency_id);

-- Everything that arrives from a call tracker, first and exactly as received: a webhook, or one answer
-- from its API. A delivery the app refused is kept too, with why. The database refuses to change or
-- delete a row here (see the triggers below), so nothing received is ever lost.
create table public.deliveries (
  id bigint generated always as identity primary key,
  agency_id uuid not null,
  connection_id uuid not null,
  received_at timestamptz not null,
  channel public.channel not null,
  -- What was asked for or sent: calls, texts, companies, numbers, recording, or call.completed.
  kind public.delivery_kind not null,
  -- The call tracker's id of the call a recording is of; null for the rest. A call's recording is the
  -- accepted recording delivery about it.
  about text,
  -- The URL read, or the path the webhook came in on.
  request text not null,
  -- The HTTP status an API answer came with; null for a webhook, or when the call tracker could not be reached.
  status integer,
  content_type text,
  signature text,
  -- The body exactly as received, byte for byte.
  body bytea not null,
  accepted boolean not null,
  refused_because text,
  -- How many calls, texts, companies or numbers an accepted answer held; null for the rest.
  item_count integer,
  check (accepted = (refused_because is null)),
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id)
);

create index deliveries_agency_newest on public.deliveries (agency_id, received_at desc, id desc);
create index deliveries_connection_kind on public.deliveries (connection_id, kind, about);

create function public.refuse_changing_deliveries()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'deliveries are kept exactly as received: % is refused', tg_op
    using errcode = 'restrict_violation';
end
$$;

create trigger deliveries_are_never_updated_or_deleted
  before update or delete on public.deliveries
  for each row execute function public.refuse_changing_deliveries();

create trigger deliveries_are_never_truncated
  before truncate on public.deliveries
  for each statement execute function public.refuse_changing_deliveries();

-- A call or a text, derived from deliveries and rebuildable from them. One per call tracker id, so a call
-- that arrives by webhook and again by API is one Message; delivery_id is the delivery its values came from.
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  connection_id uuid not null,
  kind public.message_kind not null,
  tracker_id text not null,
  company_id text not null,
  tracking_number text not null,
  customer_number text not null,
  customer_name text,
  direction public.direction not null,
  at timestamptz not null,
  status public.call_status,
  duration_seconds integer,
  body text,
  recording_url text,
  delivery_id bigint not null references public.deliveries (id),
  from_channel public.channel not null,
  unique (connection_id, kind, tracker_id),
  check ((kind = 'call') = (status is not null and duration_seconds is not null and body is null)),
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id)
);

create index messages_agency_at on public.messages (agency_id, at desc);

alter table public.agencies enable row level security;
alter table public.staff enable row level security;
alter table public.call_tracker_connections enable row level security;
alter table public.deliveries enable row level security;
alter table public.messages enable row level security;

create policy "Staff read their own agency"
  on public.agencies for select to authenticated
  using (id = (select public.my_agency_id()));

create policy "Staff read their agency's staff"
  on public.staff for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's deliveries"
  on public.deliveries for select to authenticated
  using (agency_id = (select public.my_agency_id()));

create policy "Staff read their agency's messages"
  on public.messages for select to authenticated
  using (agency_id = (select public.my_agency_id()));

-- Every public table that has row level security off. Only the secret key may ask; a test asks it.
create function public.tables_without_row_level_security()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select c.relname::text
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
$$;

revoke execute on function public.tables_without_row_level_security() from public, anon, authenticated;
grant execute on function public.tables_without_row_level_security() to service_role;
