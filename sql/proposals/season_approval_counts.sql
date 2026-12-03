-- Review only. Optional single-snapshot replacement for per-season HEAD requests.
create function public.season_approval_counts()
returns table (season_id uuid, toots bigint, boots bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.season_id,
         count(*) filter (where v.vote ~* '^[[:space:]]*TOOT[[:space:]]*$'),
         count(*) filter (where v.vote ~* '^[[:space:]]*BOOT[[:space:]]*$')
  from public.seasons as s
  join public.franchises as f on f.franchise_id = s.franchise_id
  left join public.categories as c on c.season_id = s.season_id
  left join public.looks as l on l.category_id = c.category_id
  left join public.votes as v on v.look_uuid = l.id and v.user_id is not null
  group by s.season_id
$$;
