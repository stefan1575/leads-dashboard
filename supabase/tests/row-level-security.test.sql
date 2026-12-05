-- Every table the app's data API reaches has row level security on: a table without it is open to every signed-in user.
begin;
select plan(1);
select is_empty(
  $$ select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' and not rowsecurity $$,
  'every table in public has row level security on'
);
select * from finish();
rollback;
