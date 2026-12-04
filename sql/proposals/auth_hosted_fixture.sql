-- Run once as postgres in the empty runway-review-test project.
-- A second run fails at CREATE TABLE and rolls back. Synthetic data only.
-- This fixture models the app's queries and the observed auth baseline.
-- Catalog defaults, secondary indexes, nullability and delete actions are
-- fixture choices where the repository does not establish production DDL.
begin;

create table public.themes (
  theme_id uuid primary key default gen_random_uuid(),
  page_background text,
  ground_text_primary text,
  ground_text_secondary text,
  element_fill text,
  element_text_primary text,
  element_text_secondary text,
  stacked_element_fill text,
  stacked_element_text text,
  element_border text,
  active_toot_fill text,
  active_toot_text text,
  active_boot_fill text,
  active_boot_text text
);

create table public.franchises (
  franchise_id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null
);

create table public.seasons (
  season_id uuid primary key default gen_random_uuid(),
  franchise_id uuid not null references public.franchises (franchise_id),
  season_number integer not null,
  premiere_date date,
  theme_id uuid not null references public.themes (theme_id),
  unique (franchise_id, season_number)
);

create table public.queens (
  queen_id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  display_name text not null
);

create table public.season_appearances (
  appearance_id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (season_id),
  queen_id uuid not null references public.queens (queen_id),
  display_name text,
  image_path text,
  unique (season_id, queen_id)
);

create table public.categories (
  category_id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (season_id),
  slug text not null,
  display_name text not null,
  sequence integer not null,
  unique (season_id, slug)
);

create table public.looks (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (category_id),
  appearance_id uuid not null references public.season_appearances (appearance_id),
  display_name text not null,
  sequence bigint,
  image_path text,
  look_note text
);

-- Preserve the observed pre-migration account and vote keys and shape.
create table public.users (
  user_id uuid primary key default gen_random_uuid(),
  username text not null unique,
  pin_hash text not null,
  created_at timestamptz not null default now(),
  last_login timestamptz not null default now()
);

create table public.votes (
  vote_id uuid primary key default gen_random_uuid(),
  look_uuid uuid not null references public.looks (id),
  user_id uuid not null references public.users (user_id),
  vote text not null,
  updated_at timestamptz,
  unique (look_uuid, user_id)
);

alter table public.themes enable row level security;
alter table public.franchises enable row level security;
alter table public.seasons enable row level security;
alter table public.queens enable row level security;
alter table public.season_appearances enable row level security;
alter table public.categories enable row level security;
alter table public.looks enable row level security;
alter table public.users enable row level security;
alter table public.votes enable row level security;

grant usage on schema public to anon, authenticated, service_role;
revoke all on public.themes, public.franchises, public.seasons, public.queens,
  public.season_appearances, public.categories, public.looks, public.users, public.votes
  from public, anon, authenticated, service_role;

-- The observed production baseline for these two tables. public.users has
-- no policy. The ordinary API roles cannot see user rows while RLS applies.
grant all on public.users, public.votes to anon, authenticated, service_role;
create policy "public read votes" on public.votes for select to public using (true);

-- Match observed public catalog reads. These are fixture policy definitions.
grant select on public.themes, public.franchises, public.seasons, public.queens,
  public.season_appearances, public.categories, public.looks to anon, authenticated, service_role;
create policy fixture_read_themes on public.themes for select to anon, authenticated using (true);
create policy fixture_read_franchises on public.franchises for select to anon, authenticated using (true);
create policy fixture_read_seasons on public.seasons for select to anon, authenticated using (true);
create policy fixture_read_queens on public.queens for select to anon, authenticated using (true);
create policy fixture_read_appearances on public.season_appearances for select to anon, authenticated using (true);
create policy fixture_read_categories on public.categories for select to anon, authenticated using (true);
create policy fixture_read_looks on public.looks for select to anon, authenticated using (true);

insert into public.themes values (
  '10000000-0000-4000-8000-000000000001',
  '#171323', '#ffffff', '#dcd2f6', '#282033', '#ffffff', '#eadffb',
  '#382b49', '#ffffff', '#b59ed2', '#257154', '#ffffff', '#9b384d', '#ffffff'
);

-- Route coordinates reuse the repository's season logos. All DB rows are invented.
insert into public.franchises (franchise_id, slug, name) values
  ('20000000-0000-4000-8000-000000000001', 'us', 'Fixture Runway');

insert into public.seasons (season_id, franchise_id, season_number, premiere_date, theme_id) values
  ('30000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000001', 18, '2024-01-01', '10000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000017', '20000000-0000-4000-8000-000000000001', 17, '2023-01-01', '10000000-0000-4000-8000-000000000001');

insert into public.queens (queen_id, slug, display_name) values
  ('40000000-0000-4000-8000-000000000001', 'nova-fixture', 'Nova Fixture'),
  ('40000000-0000-4000-8000-000000000002', 'vela-fixture', 'Vela Fixture');

insert into public.season_appearances (appearance_id, season_id, queen_id, display_name, image_path) values
  ('50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000018', '40000000-0000-4000-8000-000000000001', 'Nova Fixture', '/window.svg'),
  ('50000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000018', '40000000-0000-4000-8000-000000000002', 'Vela Fixture', '/globe.svg'),
  ('50000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000017', '40000000-0000-4000-8000-000000000002', 'Vela Fixture', '/globe.svg');

insert into public.categories (category_id, season_id, slug, display_name, sequence) values
  ('60000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000018', 'fixture-metallics', 'Fixture Metallics', 1),
  ('60000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000018', 'fixture-finale', 'Fixture Finale', 2),
  ('60000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000017', 'fixture-entrance', 'Fixture Entrance', 1);

insert into public.looks (id, category_id, appearance_id, display_name, sequence, image_path, look_note) values
  ('70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'Nova Fixture', 1, '/window.svg', 'The Silver Orbit'),
  ('70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', 'Vela Fixture', 2, '/globe.svg', 'The Bronze Comet'),
  ('70000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 'Nova Fixture', 1, '/file.svg', 'The Paper Crown'),
  ('70000000-0000-4000-8000-000000000004', '60000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000003', 'Vela Fixture', 1, '/globe.svg', 'The Blue Horizon');

insert into public.users (user_id, username, pin_hash) values
  ('80000000-0000-4000-8000-000000000001', 'FixtureNova', '004271'),
  ('80000000-0000-4000-8000-000000000002', 'FixtureVela', '008613');

-- Seed eight supporting voters so The Silver Orbit reaches the existing
-- community Featured Looks threshold of ten votes. No login is needed for them.
insert into public.users (username, pin_hash)
select 'FixtureVoter' || n, '0099' || lpad(n::text, 2, '0')
from generate_series(1, 8) as n;

insert into public.votes (look_uuid, user_id, vote, updated_at)
select '70000000-0000-4000-8000-000000000001', user_id,
       case when username in ('FixtureVela', 'FixtureVoter8') then 'BOOT' else 'TOOT' end,
       '2024-01-02T12:00:00Z'
from public.users;

insert into public.votes (look_uuid, user_id, vote, updated_at) values
  ('70000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000001', 'BOOT', '2024-01-02T12:01:00Z'),
  ('70000000-0000-4000-8000-000000000004', '80000000-0000-4000-8000-000000000002', 'TOOT', '2023-01-02T12:00:00Z');

notify pgrst, 'reload schema';
commit;
