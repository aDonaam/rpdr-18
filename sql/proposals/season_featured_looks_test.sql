-- Run after the synthetic fixture, auth cutover and featured looks migration.
-- All changes made by this test are rolled back.
begin;

insert into rr_private.sessions (token_digest, user_id, credential_version)
select decode(repeat(case username when 'FixtureNova' then 'aa' else 'bb' end, 32), 'hex'),
       user_id, credential_version
from public.users where username in ('FixtureNova', 'FixtureVela');

-- Supabase SQL Editor may lack SET ROLE permission for custom roles.
-- Inspect effective privileges here and verify the restricted connection separately.
do $$
declare
  role_name name;
begin
  if not has_function_privilege('rr_auth_backend',
    'rr_private.save_season_featured_looks(bytea,uuid,jsonb)', 'EXECUTE') then
    raise exception 'Backend save grant missing';
  end if;
  foreach role_name in array array['anon', 'authenticated', 'service_role', 'rr_auth_backend']::name[] loop
    if has_any_column_privilege(role_name, 'public.season_featured_looks', 'INSERT, UPDATE')
      or has_table_privilege(role_name, 'public.season_featured_looks', 'DELETE, TRUNCATE') then
      raise exception 'Direct write grant for %', role_name;
    end if;
    if role_name <> 'rr_auth_backend' and has_function_privilege(role_name,
      'rr_private.save_season_featured_looks(bytea,uuid,jsonb)', 'EXECUTE') then
      raise exception 'Unexpected save grant for %', role_name;
    end if;
  end loop;
  if not has_column_privilege('anon', 'public.season_featured_looks', 'note', 'SELECT') then
    raise exception 'Public note read grant missing';
  end if;
end;
$$;

do $$
declare
  token bytea := decode(repeat('aa', 32), 'hex');
  other bytea := decode(repeat('bb', 32), 'hex');
  season uuid := '30000000-0000-4000-8000-000000000018';
  pick jsonb := '[{"look_id":"70000000-0000-4000-8000-000000000003","note":"Unvoted"},{"look_id":"70000000-0000-4000-8000-000000000001"}]';
  invalid jsonb;
  saved jsonb;
begin
  if rr_private.save_season_featured_looks(null, season, pick) is not null then
    raise exception 'Missing session accepted';
  end if;
  saved := rr_private.save_season_featured_looks(token, season, pick);
  if saved -> 0 ->> 'note' is distinct from 'Unvoted' or saved -> 1 ->> 'position' is distinct from '2' then
    raise exception 'Ungraded selection, note or order was lost';
  end if;
  for invalid in select value from jsonb_array_elements(jsonb_build_array(
    jsonb_build_array(pick -> 0, pick -> 0),
    jsonb_build_array(jsonb_build_object('look_id', '70000000-0000-4000-8000-000000000004')),
    jsonb_build_array((pick -> 0) || jsonb_build_object('note', repeat('x', 121))),
    jsonb_build_array((pick -> 0) || jsonb_build_object('user_id', 'spoof')),
    jsonb_build_array(pick -> 0, pick -> 0, pick -> 0, pick -> 0, pick -> 0, pick -> 0)
  )) loop
    begin
      perform rr_private.save_season_featured_looks(token, season, invalid);
      raise exception 'Invalid replacement accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  if rr_private.save_season_featured_looks(other, season, '[]') <> '[]' then
    raise exception 'Empty save failed';
  end if;
  if rr_private.save_season_featured_looks(token, season, '[]') <> '[]' then
    raise exception 'Clear of existing selections failed';
  end if;
  perform rr_private.save_season_featured_looks(token, season, pick);
  perform rr_private.revoke_session(other);
  if rr_private.save_season_featured_looks(other, season, pick) is not null then
    raise exception 'Revoked session accepted';
  end if;
end;
$$;

do $$
begin
  if (select count(user_id) from public.season_featured_looks) <> 2
    or (select note from public.season_featured_looks where position = 1) is distinct from 'Unvoted' then
    raise exception 'Atomic replacement failed';
  end if;
end;
$$;

update public.looks set category_id = '60000000-0000-4000-8000-000000000002'
where id = '70000000-0000-4000-8000-000000000001';
do $$
begin
  if (select count(*) from public.season_featured_looks) <> 2 then
    raise exception 'Same-season look move lost a selection';
  end if;
end;
$$;

update public.looks set category_id = '60000000-0000-4000-8000-000000000003'
where id = '70000000-0000-4000-8000-000000000001';
do $$
begin
  if (select count(*) from public.season_featured_looks) <> 1 then
    raise exception 'Cross-season look move should remove its selection only';
  end if;
end;
$$;

-- Final synthetic look has no votes in the original fixture.
delete from public.votes where look_uuid = '70000000-0000-4000-8000-000000000003';
delete from public.looks where id = '70000000-0000-4000-8000-000000000003';
do $$
begin
  if exists (select 1 from public.season_featured_looks) then
    raise exception 'Look deletion left a selection';
  end if;
end;
$$;

select rr_private.save_season_featured_looks(decode(repeat('aa', 32), 'hex'),
  '30000000-0000-4000-8000-000000000017',
  '[{"look_id":"70000000-0000-4000-8000-000000000004"}]');
update public.categories set season_id = '30000000-0000-4000-8000-000000000018'
where category_id = '60000000-0000-4000-8000-000000000003';
do $$
begin
  if exists (select 1 from public.season_featured_looks) then
    raise exception 'Cross-season category move left a selection';
  end if;
end;
$$;

rollback;
