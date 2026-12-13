-- Read-only. Run the whole file as the project database administrator.
-- Require differences = 0, a nonzero checked_scopes, and every security check true.
-- Coverage columns report which edge cases the database actually contains.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '30s';
set local role service_role;

-- Each returned ID needs administrative catalog review.
select l.id, l.category_id, l.appearance_id, c.season_id as category_season,
       a.season_id as appearance_season
from public.looks l
left join public.categories c using (category_id)
left join public.season_appearances a using (appearance_id)
where c.season_id is null or a.season_id is null or c.season_id <> a.season_id
order by l.id;

with catalog as materialized (
  select l.id, l.category_id, l.appearance_id, l.display_name, l.sequence, l.image_path, l.look_note,
         c.season_id, s.franchise_id
  from public.looks l join public.categories c using (category_id)
  join public.seasons s using (season_id)
), normalized as (
  select l.*, v.user_id, v.vote_id, upper(regexp_replace(v.vote, '^\s+|\s+$', '', 'g')) as ballot
  from catalog l join public.votes v on v.look_uuid = l.id
  where v.user_id is not null
), valid as materialized (
  select id, appearance_id, season_id, franchise_id, user_id, vote_id, ballot
  from normalized where ballot in ('TOOT', 'BOOT')
), activity as (
  select season_id, count(*) as ballots from valid group by season_id
), populated as (
  select season_id from activity order by ballots desc, season_id limit 3
), empty as (
  select s.season_id
  from public.seasons s left join activity a using (season_id)
  where a.season_id is null
  order by exists (select from catalog l where l.season_id = s.season_id) desc, s.season_id limit 1
), selected as (
  select season_id from populated union all select season_id from empty
), subjects as (
  select s.season_id, u.user_id
  from selected s cross join lateral (
    select v.user_id from valid v where v.season_id = s.season_id
    group by v.user_id order by count(*) desc, v.user_id limit 1
  ) u
), no_votes as (
  select s.season_id, u.user_id
  from selected s cross join lateral (
    select u.user_id from public.users u
    where not exists (select from valid v where v.season_id = s.season_id and v.user_id = u.user_id)
    order by u.user_id limit 1
  ) u
), scopes as (
  select season_id, null::uuid as user_id from selected
  union all select * from subjects
  union all select * from no_votes
), snapshots as materialized (
  select row_number() over () as scope, s.*, public.rr_season_statistics(s.season_id, s.user_id) as snapshot
  from scopes s
), scoped_votes as materialized (
  select s.scope, s.season_id as destination, s.user_id as subject, v.*
  from snapshots s join public.seasons d on d.season_id = s.season_id
  join valid v on s.user_id is null or (s.user_id = v.user_id and d.franchise_id = v.franchise_id)
), expected_looks as (
  select s.scope, (to_jsonb(l) - 'season_id' - 'franchise_id') || jsonb_build_object(
    'tootCount', count(v.id) filter (where v.ballot = 'TOOT'), 'overallVoteCount', count(v.id)
  ) as row_data
  from snapshots s join catalog l on l.season_id = s.season_id
  left join scoped_votes v on v.scope = s.scope and v.id = l.id
  group by s.scope, l
), expected_groups as (
  select v.scope, row_number() over (partition by v.scope order by min(v.vote_id::text collate "C")) as position,
         jsonb_build_object(
    'user_id', v.user_id, 'appearance_id', v.appearance_id, 'username', coalesce(u.username, v.user_id::text),
    'toots', count(*) filter (where v.ballot = 'TOOT'), 'totalVotes', count(*)
  ) as row_data
  from scoped_votes v left join public.users u using (user_id)
  where v.subject is null and v.season_id = v.destination
  group by v.scope, v.user_id, v.appearance_id, u.username
), season_totals as (
  select scope, season_id, count(*) filter (where ballot = 'TOOT') as toots, count(*) as total
  from scoped_votes group by scope, season_id
), expected as (
  select scope, 'looks' as section, null::bigint as position, row_data from expected_looks
  union all select scope, 'userGroups', position, row_data from expected_groups
  union all
  select t.scope, 'seasons', null, jsonb_build_object('id', t.season_id, 'toots', t.toots, 'total', t.total)
  from season_totals t join snapshots s using (scope) where t.season_id <> s.season_id
), observed as (
  select s.scope, k.section, case when k.section = 'userGroups' then j.position end, j.row_data
  from snapshots s cross join (values ('looks'), ('userGroups'), ('seasons')) k(section)
  cross join lateral jsonb_array_elements(s.snapshot->k.section) with ordinality j(row_data, position)
), differences as (
  (select * from expected except all select * from observed)
  union all
  (select * from observed except all select * from expected)
  union all
  select scope, 'shape', null::bigint, null::jsonb from snapshots
  where (snapshot - array['looks', 'userGroups', 'seasons']) is distinct from '{}'::jsonb
    or jsonb_typeof(snapshot->'looks') is distinct from 'array'
    or jsonb_typeof(snapshot->'userGroups') is distinct from 'array'
    or jsonb_typeof(snapshot->'seasons') is distinct from 'array'
), coverage as (
  select s.*, exists (
    select from season_totals a join season_totals b on a.scope = b.scope and a.season_id <> b.season_id
    where a.scope = s.scope and a.season_id = s.season_id
      and a.toots::numeric * b.total = b.toots::numeric * a.total
  ) as tied
  from snapshots s
)
select (select count(*) from differences) as differences,
       (select count(*) from differences where section = 'looks') as look_differences,
       (select count(*) from differences where section = 'userGroups') as user_group_differences,
       (select count(*) from differences where section = 'seasons') as comparison_differences,
       count(*) as checked_scopes,
       (select count(*) from populated) as populated_seasons,
       (select count(*) from empty) as public_zero_vote_seasons,
       count(*) filter (where user_id is not null) as personal_scopes,
       (select count(*) from no_votes) as personal_zero_vote_scopes,
       count(*) filter (where user_id is null and tied) as public_tied_scopes,
       count(*) filter (where user_id is not null and tied) as personal_tied_scopes,
       (select count(distinct franchise_id) from valid) as franchises_with_votes,
       (select count(*) from catalog l left join public.season_appearances a using (appearance_id)
        where l.season_id in (select season_id from selected)
          and l.season_id is distinct from a.season_id) as sampled_catalog_mismatches
from coverage;

select p.provolatile = 's' as stable, not p.prosecdef as invoker,
       p.proconfig = array['search_path=""'] as empty_search_path,
       current_user = 'service_role' and has_function_privilege(current_user, p.oid, 'execute')
         and not has_function_privilege(current_user, p.oid, 'execute with grant option') as restricted_server_execute,
       not exists (
         select from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
         where acl.privilege_type = 'EXECUTE' and acl.grantee not in (p.proowner, current_user::regrole::oid)
       ) as no_other_execute_grants,
       not exists (
         select from pg_roles r where r.rolname in ('anon', 'authenticated', 'rr_auth_backend')
           and has_function_privilege(r.oid, p.oid, 'execute')
       ) as no_browser_or_auth_backend_execute
from pg_proc p where p.oid = 'public.rr_season_statistics(uuid,uuid)'::regprocedure;
rollback;
