-- A client's Activity: its calls and texts of a period, each with its number's Source and how far its
-- recording got. Sources come from the call tracker's listing of its numbers, derived from deliveries and
-- rebuilt with the Messages.

-- A tracking number as the call tracker's latest accepted listing names it. A Message's Source is the
-- source of the number it came in on.
create table public.tracking_numbers (
  agency_id uuid not null,
  connection_id uuid not null,
  -- The number as the call tracker writes it, as a Message's tracking_number holds it.
  number text not null,
  -- The call tracker's own id for the number.
  tracker_id text not null,
  company_id text not null,
  source text not null,
  delivery_id bigint not null references public.deliveries (id),
  primary key (connection_id, number),
  foreign key (connection_id, agency_id) references public.call_tracker_connections (id, agency_id)
);

create index tracking_numbers_agency_id on public.tracking_numbers (agency_id);

alter table public.tracking_numbers enable row level security;

create policy "Staff read their agency's tracking numbers"
  on public.tracking_numbers for select to authenticated
  using (agency_id = (select public.my_agency_id()));

-- The tries at copying the recordings of a client's calls from `since` on: every recording delivery
-- about one of them. Callers select only the columns they need, so no recording's bytes are sent. Runs
-- as the caller.
create function public.client_recording_attempts(client_id uuid, since timestamptz)
returns setof public.deliveries
language sql
stable
set search_path = ''
as $$
  select d.* from public.company_links l
  join public.messages m on m.connection_id = l.connection_id and m.company_id = l.company_id
  join public.deliveries d on d.connection_id = m.connection_id and d.kind = 'recording' and d.about = m.tracker_id
  where l.client_id = client_recording_attempts.client_id and m.kind = 'call' and m.at >= client_recording_attempts.since
  order by d.id
$$;

revoke execute on function public.client_recording_attempts(uuid, timestamptz) from public, anon;
grant execute on function public.client_recording_attempts(uuid, timestamptz) to authenticated, service_role;
