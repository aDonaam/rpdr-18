begin;

-- Prevent collisions without disclosing usernames.
lock table public.users in share row exclusive mode;
do $$
begin
  if exists (select 1 from public.users group by pg_catalog.lower(username) having count(*) > 1) then
    raise exception 'Case-insensitive username collisions must be resolved before authentication preparation';
  end if;
end;
$$;

create unique index users_username_case_insensitive_key on public.users (pg_catalog.lower(username));
alter table public.users
  add column pin_scheme text not null default 'legacy' check (pin_scheme in ('legacy', 'argon2id')),
  add column credential_version bigint not null default 1 check (credential_version > 0);

create role rr_auth_backend nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema rr_private;
revoke all on schema rr_private from public, anon, authenticated, service_role;
grant usage on schema rr_private to rr_auth_backend;

create table rr_private.rollout (
  singleton boolean primary key check (singleton),
  enabled boolean not null
);
insert into rr_private.rollout values (true, false);

create table rr_private.sessions (
  token_digest bytea primary key check (octet_length(token_digest) = 32),
  session_id uuid not null unique default gen_random_uuid(),
  user_id uuid not null references public.users (user_id) on delete cascade,
  credential_version bigint not null,
  created_at timestamptz not null default now(),
  cookie_issued_at timestamptz not null default now()
);
create index rr_sessions_user_id_idx on rr_private.sessions (user_id);

create table rr_private.login_attempts (
  scope text not null check (scope in ('source', 'account', 'known_source')),
  bucket bytea not null check (octet_length(bucket) = 32),
  attempts integer not null check (attempts >= 0),
  next_allowed_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (scope, bucket)
);
create index rr_login_attempts_expiry_idx on rr_private.login_attempts (expires_at);

create table rr_private.known_login_sources (
  bucket bytea primary key check (octet_length(bucket) = 32),
  expires_at timestamptz not null
);
create index rr_known_sources_expiry_idx on rr_private.known_login_sources (expires_at);

alter table rr_private.rollout enable row level security;
alter table rr_private.sessions enable row level security;
alter table rr_private.login_attempts enable row level security;
alter table rr_private.known_login_sources enable row level security;
revoke all on all tables in schema rr_private from public, anon, authenticated, service_role, rr_auth_backend;

create function rr_private.prune_login_buckets()
returns void language sql security definer set search_path = '' as $$
  delete from rr_private.login_attempts as a
  using (
    select scope, bucket from rr_private.login_attempts
    where expires_at <= now() order by expires_at limit 20 for update skip locked
  ) as expired where a.scope = expired.scope and a.bucket = expired.bucket;

  delete from rr_private.known_login_sources as k
  using (
    select bucket from rr_private.known_login_sources
    where expires_at <= now() order by expires_at limit 20 for update skip locked
  ) as expired where k.bucket = expired.bucket;
$$;

create function rr_private.reserve_login(p_account bytea, p_source bytea, p_pair bytea)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_source rr_private.login_attempts;
  v_account rr_private.login_attempts;
  v_attempts integer;
  v_scope text := 'account';
  v_bucket bytea := p_account;
begin
  if not exists (select 1 from rr_private.rollout where enabled) then
    raise exception using errcode = '55000', message = 'Authentication cutover pending';
  end if;

  insert into rr_private.login_attempts values ('source', p_source, 0, v_now, v_now + interval '1 minute')
  on conflict do nothing;
  select * into strict v_source from rr_private.login_attempts
  where scope = 'source' and bucket = p_source for update;
  v_now := clock_timestamp();

  if v_source.expires_at > v_now and v_source.attempts >= 30 then
    return greatest(1, ceil(extract(epoch from v_source.expires_at - v_now))::integer);
  end if;

  -- Source attempts include requests denied by the account cooldown.
  update rr_private.login_attempts
  set attempts = case when expires_at <= v_now then 1 else attempts + 1 end,
      expires_at = case when expires_at <= v_now then v_now + interval '1 minute' else expires_at end
  where scope = 'source' and bucket = p_source;

  -- A recently successful account/source pair has its own cooldown. It still
  -- uses the source budget and must pass the full credential check.
  if exists (select 1 from rr_private.known_login_sources where bucket = p_pair and expires_at > v_now) then
    v_scope := 'known_source';
    v_bucket := p_pair;
  end if;

  insert into rr_private.login_attempts values (v_scope, v_bucket, 0, v_now, v_now + interval '30 minutes')
  on conflict do nothing;
  select * into strict v_account from rr_private.login_attempts
  where scope = v_scope and bucket = v_bucket for update;
  v_now := clock_timestamp();

  if v_account.next_allowed_at > v_now then
    return greatest(1, ceil(extract(epoch from v_account.next_allowed_at - v_now))::integer);
  end if;

  v_attempts := case when v_account.expires_at <= v_now then 1 else least(v_account.attempts + 1, 101) end;
  update rr_private.login_attempts
  set attempts = v_attempts, expires_at = v_now + interval '30 minutes',
      next_allowed_at = v_now + make_interval(secs => case when v_attempts <= 10 then 0
        when v_attempts <= 20 then 2 when v_attempts <= 50 then 5
        when v_attempts <= 100 then 15 else 60 end)
  where scope = v_scope and bucket = v_bucket;

  return 0;
end;
$$;

create function rr_private.login_account(p_username text)
returns table (user_id uuid, pin_scheme text, pin_hash text, credential_version text)
language sql stable security definer set search_path = '' as $$
  select u.user_id, u.pin_scheme, case when u.pin_scheme = 'argon2id' then u.pin_hash end, u.credential_version::text
  from public.users as u
  where pg_catalog.lower(u.username) = pg_catalog.lower(p_username)
    and exists (select 1 from rr_private.rollout where enabled)
$$;

-- Admin credential changes immediately invalidate sessions. A legacy upgrade
-- also advances the version, then creates the verified session in its transaction.
create function rr_private.bump_credential_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.pin_hash is distinct from old.pin_hash or new.pin_scheme is distinct from old.pin_scheme then
    new.credential_version := old.credential_version + 1;
    delete from rr_private.sessions where user_id = old.user_id;
  end if;
  return new;
end;
$$;
create trigger users_credential_changed before update of pin_hash, pin_scheme on public.users
for each row execute function rr_private.bump_credential_version();

create function rr_private.finish_login(
  p_user_id uuid, p_version bigint, p_scheme text, p_new_hash text,
  p_nonce bytea, p_proof bytea, p_token bytea, p_previous_token bytea, p_account bytea, p_pair bytea
)
returns table (user_id uuid, username text) language plpgsql security definer set search_path = '' as $$
declare
  v_user public.users;
begin
  if not exists (select 1 from rr_private.rollout where enabled) then return; end if;
  select * into v_user from public.users as u where u.user_id = p_user_id for update;
  if not found or v_user.credential_version is distinct from p_version or v_user.pin_scheme is distinct from p_scheme then
    return;
  end if;

  if v_user.pin_scheme = 'legacy' then
    if octet_length(p_nonce) is distinct from 32 or octet_length(p_proof) is distinct from 32
       or v_user.pin_hash is null or p_new_hash is null
       or sha256(p_nonce || convert_to(v_user.pin_hash, 'UTF8')) is distinct from p_proof then
      return;
    end if;
    update public.users as u set pin_hash = p_new_hash, pin_scheme = 'argon2id', last_login = now()
    where u.user_id = p_user_id returning u.* into v_user;
  else
    -- The restricted caller has already verified the Argon2id hash for this version.
    update public.users as u set last_login = now() where u.user_id = p_user_id;
  end if;

  delete from rr_private.sessions as s where s.token_digest = p_previous_token;
  insert into rr_private.sessions (token_digest, user_id, credential_version)
  values (p_token, v_user.user_id, v_user.credential_version);
  delete from rr_private.login_attempts where scope = 'account' and bucket = p_account;
  delete from rr_private.login_attempts where scope = 'known_source' and bucket = p_pair;
  insert into rr_private.known_login_sources values (p_pair, now() + interval '30 days')
  on conflict (bucket) do update set expires_at = excluded.expires_at;
  return query select v_user.user_id, v_user.username;
end;
$$;

-- Acquire the user lock before the session lock, the same order as PIN changes.
create function rr_private.lock_session_user(p_token bytea)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_version bigint;
begin
  if not exists (select 1 from rr_private.rollout where enabled) then
    raise exception using errcode = '55000', message = 'Authentication cutover pending';
  end if;
  select s.user_id into v_user_id from rr_private.sessions as s where s.token_digest = p_token;
  if not found then return null; end if;
  select u.credential_version into v_version from public.users as u where u.user_id = v_user_id for share;
  perform 1 from rr_private.sessions as s
  where s.token_digest = p_token and s.credential_version = v_version for share;
  if not found then return null; end if;
  return v_user_id;
end;
$$;

create function rr_private.read_session(p_token bytea)
returns table (user_id uuid, username text, renewed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_renewed boolean;
begin
  if not exists (select 1 from rr_private.rollout where enabled) then
    raise exception using errcode = '55000', message = 'Authentication cutover pending';
  end if;
  -- Update only an extant, current session. Concurrent refreshes need no lock upgrade.
  update rr_private.sessions as s set cookie_issued_at = now()
  from public.users as u
  where s.token_digest = p_token and u.user_id = s.user_id
    and u.credential_version = s.credential_version and s.cookie_issued_at <= now() - interval '1 day';
  v_renewed := found;
  select u.user_id into v_user_id from rr_private.sessions as s join public.users as u using (user_id)
  where s.token_digest = p_token and u.credential_version = s.credential_version;
  return query select u.user_id, u.username, v_renewed from public.users as u where u.user_id = v_user_id;
end;
$$;

create function rr_private.revoke_session(p_token bytea)
returns void language sql security definer set search_path = '' as $$
  delete from rr_private.sessions where token_digest = p_token
$$;

create function rr_private.user_votes(p_token bytea)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := rr_private.lock_session_user(p_token);
begin
  if v_user_id is null then return null; end if;
  return (select coalesce(jsonb_object_agg(v.look_uuid, v.vote), '{}'::jsonb)
          from public.votes as v where v.user_id = v_user_id);
end;
$$;

create function rr_private.save_vote(p_token bytea, p_look_id uuid, p_vote text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := rr_private.lock_session_user(p_token);
  v_vote public.votes;
begin
  if v_user_id is null then return null; end if;
  if p_vote is null or p_vote not in ('TOOT', 'BOOT') then
    raise exception using errcode = '22023', message = 'Invalid vote';
  end if;
  insert into public.votes (look_uuid, user_id, vote, updated_at)
  values (p_look_id, v_user_id, p_vote, now())
  on conflict (look_uuid, user_id) do update set vote = excluded.vote, updated_at = excluded.updated_at
  returning * into v_vote;
  return jsonb_build_object('look_uuid', v_vote.look_uuid, 'vote', v_vote.vote, 'updated_at', v_vote.updated_at);
end;
$$;

revoke all on all functions in schema rr_private from public, anon, authenticated, service_role, rr_auth_backend;
grant execute on function rr_private.reserve_login(bytea, bytea, bytea), rr_private.login_account(text),
  rr_private.finish_login(uuid, bigint, text, text, bytea, bytea, bytea, bytea, bytea, bytea),
  rr_private.prune_login_buckets(),
  rr_private.read_session(bytea), rr_private.revoke_session(bytea), rr_private.user_votes(bytea),
  rr_private.save_vote(bytea, uuid, text) to rr_auth_backend;

commit;
