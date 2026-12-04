-- Who the signed-in staff member is, who else is staff of their agency, and finding a person by email
-- for add-staff. Staff are added and removed only through the secret key (src/server/staff.ts), so
-- staff have no policy that writes the staff table.

-- The signed-in user as staff: their id, email and agency. No row for anyone who isn't staff.
create function public.me()
returns table (user_id uuid, email text, agency_id uuid, agency_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id, u.email::text, a.id, a.name
  from public.staff s
  join auth.users u on u.id = s.user_id
  join public.agencies a on a.id = s.agency_id
  where s.user_id = (select auth.uid())
$$;

revoke execute on function public.me() from public, anon;
grant execute on function public.me() to authenticated;

-- Everyone who is staff of the signed-in user's agency, with their email, which only auth.users holds.
create function public.my_agency_staff()
returns table (user_id uuid, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id, u.email::text
  from public.staff s
  join auth.users u on u.id = s.user_id
  where s.agency_id = (select public.my_agency_id())
  order by u.email
$$;

revoke execute on function public.my_agency_staff() from public, anon;
grant execute on function public.my_agency_staff() to authenticated;

-- The user with this email, if there is one. Only the secret key may ask: add-staff uses it to check a
-- person isn't another agency's staff before it makes them a link.
create function public.user_id_by_email(email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users where lower(auth.users.email) = lower(user_id_by_email.email)
$$;

revoke execute on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;
