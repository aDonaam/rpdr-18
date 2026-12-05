begin;

-- All Looks uses looks.category_id -> categories.season_id.
alter table public.looks add constraint looks_id_category_id_key unique (id, category_id);
alter table public.categories add constraint categories_category_id_season_id_key unique (category_id, season_id);

create table public.season_featured_looks (
  user_id uuid not null references public.users (user_id) on delete cascade,
  season_id uuid not null references public.seasons (season_id) on delete cascade,
  look_id uuid not null,
  category_id uuid not null,
  position smallint not null check (position between 1 and 5),
  note text check (char_length(note) <= 120),
  primary key (user_id, season_id, look_id),
  unique (user_id, season_id, position),
  foreign key (look_id, category_id) references public.looks (id, category_id)
    on delete cascade on update cascade,
  foreign key (category_id, season_id) references public.categories (category_id, season_id)
    on delete cascade
);

create index season_featured_looks_look_idx on public.season_featured_looks (look_id, category_id);
create index season_featured_looks_category_idx on public.season_featured_looks (category_id, season_id);
create index season_featured_looks_season_idx on public.season_featured_looks (season_id);

alter table public.season_featured_looks enable row level security;
revoke all on public.season_featured_looks from public, anon, authenticated, service_role, rr_auth_backend;
grant select (user_id, season_id, look_id, position, note)
  on public.season_featured_looks to anon, authenticated, service_role;
create policy "public read personal featured looks"
  on public.season_featured_looks for select to anon, authenticated using (true);

-- Preserve picks during category changes inside a season. Remove picks before
-- a cross-season update so they never appear in a different carousel.
create function rr_private.prune_featured_look_move()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_season_id uuid;
begin
  select c.season_id into v_season_id
  from public.categories as c where c.category_id = new.category_id for share;
  delete from public.season_featured_looks as f
  where f.look_id = old.id and f.season_id is distinct from v_season_id;
  return new;
end;
$$;

create function rr_private.prune_featured_category_move()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.season_featured_looks as f
  where f.category_id = old.category_id and f.season_id = old.season_id;
  return new;
end;
$$;

create trigger prune_featured_look_move before update of category_id on public.looks
for each row when (old.category_id is distinct from new.category_id)
execute function rr_private.prune_featured_look_move();

create trigger prune_featured_category_move before update of season_id on public.categories
for each row when (old.season_id is distinct from new.season_id)
execute function rr_private.prune_featured_category_move();

create function rr_private.save_season_featured_looks(p_token bytea, p_season_id uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := rr_private.lock_session_user(p_token);
  v_item jsonb;
  v_look_id uuid;
  v_look_ids uuid[] := array[]::uuid[];
  v_locked integer;
begin
  if v_user_id is null then return null; end if;

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Expected an array of selections';
  end if;
  if jsonb_array_length(p_items) > 5 then
    raise exception using errcode = '22023', message = 'Select at most five looks';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Invalid selection';
    end if;
    if v_item - array['look_id', 'note'] <> '{}'::jsonb
      or jsonb_typeof(v_item -> 'look_id') is distinct from 'string'
      or coalesce(jsonb_typeof(v_item -> 'note'), 'null') not in ('string', 'null')
      or char_length(v_item ->> 'note') > 120 then
      raise exception using errcode = '22023', message = 'Invalid look or note';
    end if;
    v_look_id := (v_item ->> 'look_id')::uuid;
    if v_look_id = any(v_look_ids) then
      raise exception using errcode = '22023', message = 'Selections must be distinct';
    end if;
    v_look_ids := array_append(v_look_ids, v_look_id);
  end loop;

  -- Serialize replacements even when the existing carousel is empty.
  perform pg_advisory_xact_lock(hashtextextended(
    'season_featured_looks:' || v_user_id::text || ':' || p_season_id::text, 0
  ));
  perform 1 from public.seasons where season_id = p_season_id for key share;
  if not found then
    raise exception using errcode = '22023', message = 'Season does not exist';
  end if;

  perform l.id from public.looks as l
  join public.categories as c on c.category_id = l.category_id
  where l.id = any(v_look_ids) and c.season_id = p_season_id
  order by l.id for share of l, c;
  get diagnostics v_locked = row_count;
  if v_locked <> cardinality(v_look_ids) then
    raise exception using errcode = '22023', message = 'Select looks from this season';
  end if;

  delete from public.season_featured_looks where user_id = v_user_id and season_id = p_season_id;
  insert into public.season_featured_looks (user_id, season_id, look_id, category_id, position, note)
  select v_user_id, p_season_id, l.id, l.category_id, item.position::smallint, item.value ->> 'note'
  from jsonb_array_elements(p_items) with ordinality as item(value, position)
  join public.looks as l on l.id = (item.value ->> 'look_id')::uuid;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'look_id', f.look_id, 'position', f.position, 'note', f.note
    ) order by f.position), '[]'::jsonb)
    from public.season_featured_looks as f where f.user_id = v_user_id and f.season_id = p_season_id
  );
end;
$$;

revoke all on function rr_private.prune_featured_look_move(), rr_private.prune_featured_category_move(),
  rr_private.save_season_featured_looks(bytea, uuid, jsonb)
  from public, anon, authenticated, service_role, rr_auth_backend;
grant execute on function rr_private.save_season_featured_looks(bytea, uuid, jsonb) to rr_auth_backend;

notify pgrst, 'reload schema';
commit;
