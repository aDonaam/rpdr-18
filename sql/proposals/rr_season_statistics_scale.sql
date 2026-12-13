-- Disposable local auth_hosted_fixture database only. Use a fresh database per run.
-- Default 24 ballots per look. Set rr.statistics_scale_ballots = '240' in the
-- same session before running the file for the larger synthetic dataset.
begin;
do $$
declare
  ballots_per_look int := coalesce(current_setting('rr.statistics_scale_ballots', true), '24')::int;
begin
  if not exists (
    select from public.franchises
    where franchise_id = '20000000-0000-4000-8000-000000000001' and name = 'Fixture Runway'
  ) then
    raise exception 'Scale setup requires the disposable auth fixture database';
  end if;
  if ballots_per_look not in (24, 240) then
    raise exception 'Use 24 or 240 ballots per look';
  end if;

  insert into public.franchises (franchise_id, slug, name)
  select md5('scale-franchise-' || n)::uuid, 'scale-fixture-' || n, 'Scale Fixture ' || n
  from generate_series(1, 2) n;

  insert into public.seasons (season_id, franchise_id, season_number, theme_id)
  select md5('scale-season-' || n)::uuid, md5('scale-franchise-' || (case when n <= 4 then 1 else 2 end))::uuid,
         n, theme_id
  from generate_series(1, 7) n
  cross join (select theme_id from public.seasons where season_id = '30000000-0000-4000-8000-000000000018') fixture;

  insert into public.queens (queen_id, slug, display_name)
  select md5('scale-queen-' || q)::uuid, 'scale-queen-' || q, 'Scale Queen ' || q from generate_series(1, 8) q;

  insert into public.season_appearances (appearance_id, season_id, queen_id)
  select md5('scale-appearance-' || s || '-' || q)::uuid, md5('scale-season-' || s)::uuid, md5('scale-queen-' || q)::uuid
  from generate_series(1, 7) s cross join generate_series(1, 8) q;

  insert into public.categories (category_id, season_id, slug, display_name, sequence)
  select md5('scale-category-' || s || '-' || c)::uuid, md5('scale-season-' || s)::uuid, 'scale-category-' || c,
         'Scale Category ' || c, c
  from generate_series(1, 7) s cross join generate_series(1, 5) c;

  insert into public.looks (id, category_id, appearance_id, display_name, sequence, image_path, look_note)
  select md5('scale-look-' || s || '-' || l)::uuid,
         md5('scale-category-' || s || '-' || (1 + l % 5))::uuid,
         md5('scale-appearance-' || (case when s = 1 and l = 1 then 2 else s end) || '-' || (1 + l % 8))::uuid,
         'Scale Look ' || l, l, '/window.svg', 'Synthetic reference look'
  from generate_series(1, 7) s
  cross join lateral generate_series(1, case s when 1 then 193 when 7 then 1 else 133 end) l;

  insert into public.users (user_id, username, pin_hash)
  select md5('scale-voter-' || u)::uuid, 'ScaleVoter' || u, 'fixture'
  from generate_series(0, ballots_per_look * 3 / 2 - 1) u;

  insert into public.votes (look_uuid, user_id, vote)
  select md5('scale-look-' || s || '-' || l)::uuid, md5('scale-voter-' || u)::uuid,
         case when u % 2 = 0 then E' \ttoOt\n' else 'BOOT' end
  from generate_series(1, 6) s
  cross join lateral generate_series(1, case s when 1 then 193 else 133 end) l
  cross join generate_series(0, ballots_per_look - 1) o
  cross join lateral (select (o + l * 7) % (ballots_per_look * 3 / 2)) voter(u);

  insert into public.votes (look_uuid, user_id, vote)
  values (md5('scale-look-7-1')::uuid, md5('scale-voter-0')::uuid, 'TOOTING');
end;
$$;
commit;
analyze public.votes, public.looks, public.seasons, public.franchises, public.categories,
        public.season_appearances, public.users;
