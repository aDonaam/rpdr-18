-- Apply immediately before promoting the new deployment. This intentionally
-- disables login and vote writes in earlier deployments, including old URLs.
begin;

revoke all privileges on table public.users, public.votes
  from public, anon, authenticated, service_role, rr_auth_backend;

do $$
declare
  target record;
  api_role name;
begin
  for target in
    select table_name, string_agg(quote_ident(column_name), ', ' order by ordinal_position) as columns
    from information_schema.columns where table_schema = 'public' and table_name in ('users', 'votes')
    group by table_name
  loop
    execute format('revoke all privileges (%s) on table public.%I from public, anon, authenticated, service_role, rr_auth_backend',
                   target.columns, target.table_name);
  end loop;

  foreach api_role in array array['anon', 'authenticated', 'service_role', 'rr_auth_backend']::name[]
  loop
    if has_any_column_privilege(api_role, 'public.votes', 'INSERT, UPDATE')
       or has_table_privilege(api_role, 'public.votes', 'DELETE, TRUNCATE, TRIGGER')
       or has_any_column_privilege(api_role, 'public.users', 'INSERT, UPDATE')
       or has_table_privilege(api_role, 'public.users', 'DELETE, TRUNCATE, TRIGGER')
       or has_column_privilege(api_role, 'public.users', 'pin_hash', 'SELECT')
       or has_column_privilege(api_role, 'public.users', 'pin_scheme', 'SELECT')
       or has_column_privilege(api_role, 'public.users', 'credential_version', 'SELECT') then
      raise exception 'Unexpected effective access for %; inspect inherited privileges before cutover', api_role;
    end if;
  end loop;
end;
$$;

grant select on table public.votes to anon, authenticated, service_role;
grant select (user_id, username) on table public.users to service_role;
-- The existing public read votes RLS policy continues to apply.

update rr_private.rollout set enabled = true where singleton;

commit;
