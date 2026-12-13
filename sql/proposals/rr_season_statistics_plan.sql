-- psql only. Pass -v season_id=<uuid> -v user_id=<uuid> for a populated season.
-- Optionally pass -v nested=on if the test DB administrator can load auto_explain.
\set ON_ERROR_STOP on
begin transaction isolation level repeatable read read only;
set local statement_timeout = '30s';
\if :{?nested}
load 'auto_explain';
set local auto_explain.log_min_duration = 0;
set local auto_explain.log_analyze = on;
set local auto_explain.log_timing = off;
set local auto_explain.log_buffers = on;
set local auto_explain.log_nested_statements = on;
set local auto_explain.log_level = 'notice';
\endif
set local role service_role;
set local search_path = '';

\echo Installed public RPC
explain (analyze, buffers, timing off, settings)
select public.rr_season_statistics(:'season_id'::uuid, null);
\echo Installed personal RPC
explain (analyze, buffers, timing off, settings)
select public.rr_season_statistics(:'season_id'::uuid, :'user_id'::uuid);
\if :{?nested}
reset role;
set local auto_explain.log_min_duration = -1;
set local role service_role;
\endif

-- EXPLAIN of the outer call can hide the function plan. Explain the exact
-- installed SQL with bound arguments, even on projects without auto_explain.
select 'prepare rr_statistics_body(uuid, uuid) as ' ||
       replace(replace(prosrc, 'p_season', '$1'), 'p_user', '$2')
from pg_proc
where oid = 'public.rr_season_statistics(uuid,uuid)'::regprocedure
\gexec
\echo Public function body
explain (analyze, buffers, timing off, settings)
execute rr_statistics_body(:'season_id', null);
\echo Personal function body
explain (analyze, buffers, timing off, settings)
execute rr_statistics_body(:'season_id', :'user_id');
deallocate rr_statistics_body;

-- SQL equivalents of the existing-schema first pages. Include the exact count
-- branch and per-look embedded counts. PostgREST adds its own response wrapper.
prepare rr_statistics_count_page(uuid, uuid, boolean) as
with matching as not materialized (
  select l.id, c.season_id
  from public.looks l join public.categories c using (category_id)
  join public.seasons s using (season_id) join public.franchises f using (franchise_id)
  where (not $3 and s.season_id = $1) or
        ($3 and s.season_id <> $1 and
         ($2 is null or s.franchise_id = (select franchise_id from public.seasons where season_id = $1)))
), page as (
  select m.id, m.season_id, t.n as toots, b.n as boots
  from matching m
  cross join lateral (
    select count(*) as n from public.votes v where v.look_uuid = m.id
      and v.user_id is not null and ($2 is null or v.user_id = $2) and v.vote ~* '^[[:space:]]*TOOT[[:space:]]*$'
  ) t
  cross join lateral (
    select count(*) as n from public.votes v where v.look_uuid = m.id
      and v.user_id is not null and ($2 is null or v.user_id = $2) and v.vote ~* '^[[:space:]]*BOOT[[:space:]]*$'
  ) b
  order by m.id limit 1000
)
select json_agg(page), (select count(*) from matching) from page;

prepare rr_statistics_ballot_page(uuid) as
with matching as not materialized (
  select v.vote_id, v.look_uuid, v.user_id, v.vote, l.appearance_id, l.category_id, c.season_id
  from public.votes v join public.looks l on l.id = v.look_uuid
  join public.categories c using (category_id)
  where c.season_id = $1 and v.user_id is not null and v.vote ~* '^[[:space:]]*(TOOT|BOOT)[[:space:]]*$'
), page as (
  select m.*, u.username from matching m left join public.users u using (user_id)
  order by m.vote_id limit 1000
)
select json_agg(page), (select count(*) from matching) from page;

\echo Existing schema public active-look counts, comparison counts, and ballot pages
explain (analyze, buffers, timing off, settings) execute rr_statistics_count_page(:'season_id', null, false);
explain (analyze, buffers, timing off, settings) execute rr_statistics_count_page(:'season_id', null, true);
explain (analyze, buffers, timing off, settings) execute rr_statistics_ballot_page(:'season_id');
\echo Existing schema personal active-look and comparison counts
explain (analyze, buffers, timing off, settings) execute rr_statistics_count_page(:'season_id', :'user_id', false);
explain (analyze, buffers, timing off, settings) execute rr_statistics_count_page(:'season_id', :'user_id', true);
deallocate rr_statistics_count_page;
deallocate rr_statistics_ballot_page;
rollback;
