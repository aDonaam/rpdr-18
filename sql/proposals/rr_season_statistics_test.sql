-- Isolated auth_hosted_fixture.sql database only. Exercise catalog mutations in a rolled-back transaction.
begin;
do $$
declare
  season18 uuid := '30000000-0000-4000-8000-000000000018';
  season17 uuid := '30000000-0000-4000-8000-000000000017';
  nova uuid := '80000000-0000-4000-8000-000000000001';
  metallic uuid := '60000000-0000-4000-8000-000000000001';
  finale uuid := '60000000-0000-4000-8000-000000000002';
  entrance uuid := '60000000-0000-4000-8000-000000000003';
  orbit uuid := '70000000-0000-4000-8000-000000000001';
  appearance uuid := '50000000-0000-4000-8000-000000000001';
  franchise uuid := '20000000-0000-4000-8000-000000000001';
  other_franchise uuid := gen_random_uuid();
  empty_season uuid;
  empty_look uuid;
  s uuid; c uuid; l uuid; snap jsonb; row_data jsonb;
begin
  assert exists (select 1 from public.users where user_id = nova and username = 'FixtureNova');
  snap := public.rr_season_statistics(season18);
  select value into strict row_data from jsonb_array_elements(snap->'looks') where value->>'id' = orbit::text;
  assert (row_data->>'tootCount')::int = 8 and (row_data->>'overallVoteCount')::int = 10;
  assert (select sum((value->>'totalVotes')::int) from jsonb_array_elements(snap->'userGroups')) = 11;
  snap := public.rr_season_statistics(season18, nova);
  assert jsonb_array_length(snap->'userGroups') = 0;
  assert (select sum((value->>'overallVoteCount')::int) from jsonb_array_elements(snap->'looks')) = 2;
  assert jsonb_array_length(snap->'seasons') = 0;

  insert into public.seasons (franchise_id, season_number, theme_id)
    select franchise_id, 99, theme_id from public.seasons where season_id = season18
    returning season_id into empty_season;
  insert into public.categories (season_id, slug, display_name, sequence) values (empty_season, 'empty', 'Empty', 1)
    returning category_id into c;
  insert into public.looks (category_id, appearance_id, display_name) values (c, appearance, 'Unvoted look')
    returning id into empty_look;
  insert into public.votes (look_uuid, user_id, vote) values (empty_look, nova, 'TOOTING');
  for snap in select public.rr_season_statistics(empty_season)
              union all select public.rr_season_statistics(empty_season, nova)
  loop
    assert jsonb_array_length(snap->'looks') = 1;
    assert jsonb_array_length(snap->'userGroups') = 0;
    assert (snap#>>'{looks,0,tootCount}')::int = 0 and (snap#>>'{looks,0,overallVoteCount}')::int = 0;
  end loop;

  insert into public.franchises values (other_franchise, 'other-fixture', 'Other fixture');
  insert into public.users (username, pin_hash)
    select 'BulkFixture' || n, 'fixture' from generate_series(1, 500) as n;
  for n in 1..31 loop
    insert into public.seasons (franchise_id, season_number, theme_id)
      select case when n = 31 then other_franchise else franchise end, 100+n, theme_id
      from public.seasons where season_id = season18 returning season_id into s;
    insert into public.categories (season_id, slug, display_name, sequence) values (s, 'cat', 'Cat', 1)
      returning category_id into c;
    insert into public.looks (category_id, appearance_id, display_name) values (c, appearance, 'Look') returning id into l;
    insert into public.votes (look_uuid,user_id,vote) values (l,nova,E' \ttoOt\n');
    insert into public.votes (look_uuid, user_id, vote)
      select l, u.user_id, case when right(u.username,1) in ('1','3','5','7','9') then 'TOOT' else 'BOOT' end
      from public.users u where u.username like 'BulkFixture%';
  end loop;
  assert (select count(*) from public.votes) > 15500;
  assert jsonb_array_length(public.rr_season_statistics(season18)->'seasons') = 32;
  snap := public.rr_season_statistics(season18, nova);
  assert jsonb_array_length(snap->'seasons') = 30;
  assert (select bool_and((value->>'toots')::int = 1 and (value->>'total')::int = 1)
          from jsonb_array_elements(snap->'seasons'));
  insert into public.looks (category_id, appearance_id, display_name) values (metallic, appearance, 'Rounding fixture')
    returning id into l;
  insert into public.votes (look_uuid,user_id,vote)
    select l, user_id, case when n <= 101 then 'TOOT' else 'BOOT' end
    from generate_series(1,200) as n join public.users on username = 'BulkFixture' || n;
  select value into strict row_data from jsonb_array_elements(public.rr_season_statistics(season18)->'looks')
    where value->>'id' = l::text;
  assert (row_data->>'tootCount')::int = 101 and (row_data->>'overallVoteCount')::int = 200;
  update public.looks set category_id = finale where id = orbit;
  select value into strict row_data from jsonb_array_elements(public.rr_season_statistics(season18)->'looks')
    where value->>'id' = orbit::text;
  assert row_data->>'category_id' = finale::text and (row_data->>'overallVoteCount')::int = 10;
  update public.looks set category_id = entrance where id = orbit;
  assert not exists (select from jsonb_array_elements(public.rr_season_statistics(season18)->'looks')
                     where value->>'id' = orbit::text);
  assert (select sum((value->>'overallVoteCount')::int)
          from jsonb_array_elements(public.rr_season_statistics(season17)->'looks')) = 11;
  assert exists (
    select from jsonb_array_elements(public.rr_season_statistics(season17)->'userGroups') g
    where g->>'appearance_id' = appearance::text and (g->>'totalVotes')::int = 1
  );
  delete from public.votes where look_uuid = orbit;
  delete from public.looks where id = orbit;
  assert (select sum((value->>'overallVoteCount')::int)
          from jsonb_array_elements(public.rr_season_statistics(season17)->'looks')) = 1;
end;
$$;
-- Use the deployed session-scoped writer under its restricted role.
insert into rr_private.sessions (token_digest, user_id, credential_version)
select sha256('8d-local-fixture'::bytea), user_id, credential_version from public.users where username = 'FixtureNova';
set local role rr_auth_backend;
do $$
declare
  token bytea := sha256('8d-local-fixture'::bytea);
  look_id uuid := '70000000-0000-4000-8000-000000000003';
begin
  assert rr_private.save_vote(token, look_id, 'TOOT')->>'vote' = 'TOOT';
  assert rr_private.save_vote(token, look_id, 'BOOT')->>'vote' = 'BOOT';
  assert rr_private.save_vote(sha256('absent'::bytea), look_id, 'TOOT') is null;
  begin
    perform rr_private.save_vote(token, look_id, 'invalid');
    raise exception 'Invalid vote succeeded';
  exception when invalid_parameter_value then null;
  end;
  assert rr_private.user_votes(token)->>look_id::text = 'BOOT';
end;
$$;
reset role;
set local role service_role;
do $$
declare measured jsonb;
begin
  select value into strict measured from jsonb_array_elements(public.rr_season_statistics(
    '30000000-0000-4000-8000-000000000018')->'looks')
  where value->>'id' = '70000000-0000-4000-8000-000000000003';
  assert (measured->>'tootCount')::int = 0 and (measured->>'overallVoteCount')::int = 1;
end;
$$;
rollback;
