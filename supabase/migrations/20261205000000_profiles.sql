-- Each staff member's own profile. A user reads and writes only their own row.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 100)
);

alter table public.profiles enable row level security;

create policy "A user reads their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "A user creates their own profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "A user renames their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
