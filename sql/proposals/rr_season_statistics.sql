-- Grouped overview. Apply as one transaction after reviewing the verification script.
begin;
create function public.rr_season_statistics(p_season uuid, p_user uuid default null)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with destination as (
    select season_id, franchise_id from public.seasons where season_id = p_season
  ), active_looks as materialized (
    select l.id, l.category_id, l.appearance_id, l.display_name, l.sequence, l.image_path, l.look_note
    from public.looks l join public.categories c using (category_id)
    where c.season_id = p_season
  ), personal_votes as materialized (
    -- At most one ballot per look and user. Use the existing (look_uuid, user_id)
    -- key and reuse these ballots for both the active look counts and comparison.
    select l.id, s.season_id, v.vote ~* '^[[:space:]]*TOOT[[:space:]]*$' as toot
    from destination d join public.seasons s using (franchise_id)
    join public.franchises f on f.franchise_id = s.franchise_id
    join public.categories c on c.season_id = s.season_id join public.looks l using (category_id)
    cross join lateral (
      select vote from public.votes
      where look_uuid = l.id and user_id = p_user
      limit 1
    ) v
    where p_user is not null and v.vote ~* '^[[:space:]]*(TOOT|BOOT)[[:space:]]*$'
  ), active_votes as materialized (
    select l.id, l.appearance_id, v.user_id, v.vote_id, v.vote ~* '^[[:space:]]*TOOT[[:space:]]*$' as toot
    from active_looks l join public.votes v on v.look_uuid = l.id
    where p_user is null and v.user_id is not null
      and v.vote ~* '^[[:space:]]*(TOOT|BOOT)[[:space:]]*$'
    union all
    select l.id, l.appearance_id, p_user, null::uuid, v.toot
    from active_looks l join personal_votes v using (id)
  ), look_totals as (
    select id, count(*) filter (where toot) as "tootCount", count(*) as "overallVoteCount"
    from active_votes group by id
  ), looks as (
    select l.*, coalesce(t."tootCount", 0) as "tootCount", coalesce(t."overallVoteCount", 0) as "overallVoteCount"
    from active_looks l left join look_totals t using (id)
  ), user_totals as (
    -- Preserve fallback insertion order when all leaderboard tie-breakers compare equal.
    select user_id, appearance_id, count(*) filter (where toot) as toots, count(*) as "totalVotes",
           min(vote_id::text collate "C") as first_ballot
    from active_votes where p_user is null group by user_id, appearance_id
  ), user_groups as (
    select t.*, coalesce(u.username, t.user_id::text) as username
    from user_totals t left join public.users u using (user_id)
  ), comparisons as (
    select s.season_id as id, count(*) filter (where v.vote ~* '^[[:space:]]*TOOT[[:space:]]*$') as toots,
           count(*) as total
    from public.votes v
    join public.looks l on l.id = v.look_uuid join public.categories c using (category_id)
    join public.seasons s using (season_id) join public.franchises f on f.franchise_id = s.franchise_id
    cross join destination d
    where p_user is null and s.season_id <> d.season_id and v.user_id is not null
      and v.vote ~* '^[[:space:]]*(TOOT|BOOT)[[:space:]]*$'
    group by s.season_id
    union all
    select season_id, count(*) filter (where toot), count(*)
    from personal_votes where season_id <> p_season group by season_id
  )
  select jsonb_build_object(
    'looks', coalesce((select jsonb_agg(l order by l.id) from looks l), '[]'::jsonb),
    'userGroups', coalesce((select jsonb_agg(to_jsonb(u) - 'first_ballot' order by u.first_ballot) from user_groups u), '[]'::jsonb),
    'seasons', coalesce((select jsonb_agg(c) from comparisons c), '[]'::jsonb)
  ) from destination
$$;
revoke all on function public.rr_season_statistics(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.rr_season_statistics(uuid, uuid) to service_role;
do $$
declare
  rpc oid := 'public.rr_season_statistics(uuid,uuid)'::regprocedure;
begin
  -- Abort installation if project default or inherited privileges broaden access.
  if exists (
    select from pg_proc p
    cross join lateral aclexplode(p.proacl) acl
    where p.oid = rpc and acl.privilege_type = 'EXECUTE'
      and acl.grantee not in (p.proowner, 'service_role'::regrole::oid)
  ) or exists (
    select from pg_roles r where r.rolname in ('anon', 'authenticated', 'rr_auth_backend')
      and has_function_privilege(r.oid, rpc, 'execute')
  ) or has_function_privilege('service_role', rpc, 'execute with grant option') then
    raise exception 'Unexpected rr_season_statistics execution privileges';
  end if;
end;
$$;
notify pgrst, 'reload schema';
commit;
