-- Stub schema. Shared catalog metadata is kept apart from user-owned data.
-- Provider refreshes only ever touch catalog tables; nothing in a refresh path
-- writes to library_entries, notes, sessions, progress, tags or collections.

create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

-- ───────────────────────── Reference dimensions ─────────────────────────

create table countries (
  code text primary key check (code ~ '^[A-Z]{2}$'),  -- ISO 3166-1 alpha-2
  name text not null
);

create table languages (
  code text primary key check (code ~ '^[a-z]{2,3}$'), -- ISO 639-1 (or 639-2 when no 2-letter code)
  name text not null
);

create table genres (
  id text primary key,          -- e.g. 'tmdb:18', 'manual:slice-of-life'
  name text not null,
  provider text not null
);

-- ───────────────────────── Catalog: titles ─────────────────────────

create table titles (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('movie', 'tv')),
  source text not null check (source in ('tmdb', 'demo', 'manual')),
  -- Manual titles belong to one user and are private to them. Provider titles are shared.
  owner_user_id uuid references auth.users(id) on delete cascade,
  display_title text not null,
  original_title text,
  original_language text references languages(code),
  overview text,
  tagline text,
  release_date date,            -- movie release / series first air date; null = unknown
  last_air_date date,
  release_year int generated always as (extract(year from release_date)::int) stored,
  runtime_minutes int check (runtime_minutes is null or runtime_minutes > 0),       -- movie runtime
  episode_runtime_minutes int check (episode_runtime_minutes is null or episode_runtime_minutes > 0),
  production_status text,       -- provider text, e.g. 'Returning Series', 'Ended', 'Released'
  format text,                  -- tv type ('Scripted', 'Miniseries', 'Documentary'...) or 'Feature'
  number_of_seasons int,
  number_of_episodes int,
  poster_path text,
  backdrop_path text,
  external_rating numeric(4,2), -- provider audience score, always shown with its source
  external_rating_count int,
  external_rating_source text,
  is_animation boolean not null default false,
  is_anime boolean not null default false,
  anime_basis text,             -- the transparent rule that produced is_anime
  homepage text,
  extra jsonb not null default '{}'::jsonb,   -- trailers, related snapshots, external links
  details_fetched_at timestamptz,
  refresh_failed_at timestamptz,
  refresh_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((source = 'manual') = (owner_user_id is not null))
);

create index titles_display_trgm on titles using gin (lower(display_title) gin_trgm_ops);
create index titles_original_trgm on titles using gin (lower(coalesce(original_title, '')) gin_trgm_ops);
create index titles_owner_idx on titles (owner_user_id) where owner_user_id is not null;
create index titles_stale_idx on titles (details_fetched_at) where source <> 'manual';

-- Unique external identity: provider + media type + provider id.
-- TMDB movie 1396 and TMDB tv 1396 are different titles, so media_type is part of the key.
create table title_identities (
  provider text not null,       -- 'tmdb', 'demo', 'imdb', 'tvdb', 'wikidata'
  media_type text not null,     -- 'movie', 'tv', or 'title' for providers without the split (imdb)
  external_id text not null,
  title_id uuid not null references titles(id) on delete cascade,
  is_primary boolean not null default false,  -- the provider record we fetch metadata from
  created_at timestamptz not null default now(),
  primary key (provider, media_type, external_id)
);
create index title_identities_title_idx on title_identities (title_id);
create unique index title_identities_one_primary on title_identities (title_id) where is_primary;

create table title_countries (
  title_id uuid not null references titles(id) on delete cascade,
  country_code text not null references countries(code),
  role text not null check (role in ('origin', 'production')),
  primary key (title_id, country_code, role)
);
create index title_countries_code_idx on title_countries (country_code, title_id);

create table title_languages (
  title_id uuid not null references titles(id) on delete cascade,
  language_code text not null references languages(code),
  role text not null check (role in ('original', 'spoken')),
  primary key (title_id, language_code, role)
);
create index title_languages_code_idx on title_languages (language_code, title_id);

create table title_genres (
  title_id uuid not null references titles(id) on delete cascade,
  genre_id text not null references genres(id),
  primary key (title_id, genre_id)
);
create index title_genres_genre_idx on title_genres (genre_id, title_id);

create table title_alt_titles (
  title_id uuid not null references titles(id) on delete cascade,
  title text not null,
  country_code text,
  kind text,
  primary key (title_id, title)
);
create index title_alt_titles_trgm on title_alt_titles using gin (lower(title) gin_trgm_ops);

-- ───────────────────────── Catalog: people & credits ─────────────────────────

create table people (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_id text not null,
  name text not null,
  original_name text,
  profile_path text,
  biography text,
  birthday date,
  deathday date,
  place_of_birth text,
  known_for_department text,
  filmography jsonb,            -- normalized snapshot of provider credits (not ingested as titles)
  details_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, external_id)
);

create table credits (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references titles(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  credit_type text not null check (credit_type in ('cast', 'crew')),
  character text,
  job text,
  department text,
  is_voice boolean not null default false,
  episode_count int,
  ordering int not null default 0,
  credit_key text not null,     -- dedupe key: credit_type + character/job
  unique (title_id, person_id, credit_key)
);
create index credits_title_idx on credits (title_id, credit_type, ordering);
create index credits_person_idx on credits (person_id);

-- ───────────────────────── Catalog: seasons & episodes ─────────────────────────

create table seasons (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references titles(id) on delete cascade,
  season_number int not null check (season_number >= 0),  -- 0 = specials
  name text,
  overview text,
  air_date date,
  episode_count int,
  poster_path text,
  episodes_fetched_at timestamptz,
  unique (title_id, season_number)
);

create table episodes (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references titles(id) on delete cascade,
  season_id uuid not null references seasons(id) on delete cascade,
  season_number int not null,
  episode_number int not null,
  name text,
  overview text,
  air_date date,                -- null = unknown; treated as not yet available
  runtime_minutes int,
  still_path text,
  provider_episode_id text,
  unique (title_id, season_number, episode_number)
);
create index episodes_title_order_idx on episodes (title_id, season_number, episode_number);

-- ───────────────────────── Provider operations ─────────────────────────

create table provider_cache (
  key text primary key,
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);

create table provider_requests (
  id bigint generated always as identity primary key,
  provider text not null,
  resource text not null,       -- path only, never query strings with credentials
  status_code int,
  ok boolean not null,
  error text,
  duration_ms int,
  created_at timestamptz not null default now()
);
create index provider_requests_created_idx on provider_requests (created_at desc);

create table rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

-- ───────────────────────── Users ─────────────────────────

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table library_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title_id uuid not null references titles(id) on delete restrict,
  status text not null default 'plan_to_watch'
    check (status in ('plan_to_watch', 'watching', 'completed', 'on_hold', 'dropped')),
  -- Missing rating is valid and is never treated as zero.
  rating numeric(3,1) check (rating is null or (rating >= 0.5 and rating <= 10 and rating * 2 = trunc(rating * 2))),
  rated_at timestamptz,
  favorite boolean not null default false,
  review text not null default '',
  review_spoiler boolean not null default false,
  notes text not null default '',
  notes_spoiler boolean not null default false,
  notes_version int not null default 0,
  review_version int not null default 0,
  started_on date,
  completed_on date,            -- never invented: null when the user didn't say
  current_cycle int not null default 1 check (current_cycle >= 1),
  include_specials boolean not null default false,
  last_watched_at timestamptz,
  -- Personal corrections. They override provider metadata for this user only.
  override_is_anime boolean,
  override_countries text[],
  override_kind_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, title_id)    -- one primary entry per user and canonical title
);
create index library_entries_user_status_idx on library_entries (user_id, status);
create index library_entries_user_rating_idx on library_entries (user_id, rating desc nulls last);
create index library_entries_user_created_idx on library_entries (user_id, created_at desc);
create index library_entries_user_updated_idx on library_entries (user_id, updated_at desc);
create index library_entries_user_watched_idx on library_entries (user_id, last_watched_at desc nulls last);
create index library_entries_notes_trgm on library_entries using gin (lower(notes) gin_trgm_ops);
create index library_entries_review_trgm on library_entries using gin (lower(review) gin_trgm_ops);
create index library_entries_title_idx on library_entries (title_id);

create table tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index tags_user_name_uq on tags (user_id, lower(name));

create table entry_tags (
  entry_id uuid not null references library_entries(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (entry_id, tag_id)
);
create index entry_tags_tag_idx on entry_tags (tag_id);

create table collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index collections_user_name_uq on collections (user_id, lower(name));

create table collection_items (
  collection_id uuid not null references collections(id) on delete cascade,
  entry_id uuid not null references library_entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position int not null default 0,
  added_at timestamptz not null default now(),
  primary key (collection_id, entry_id)
);
create index collection_items_entry_idx on collection_items (entry_id);

-- Watch diary. One row per viewing; rewatches never overwrite earlier rows.
create table watch_sessions (
  id uuid primary key default gen_random_uuid(),  -- client-generated ids make retries idempotent
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references library_entries(id) on delete cascade,
  cycle int not null default 1,
  is_rewatch boolean not null default false,
  started_on date,
  finished_on date,             -- null = date unknown (not invented)
  rating numeric(3,1) check (rating is null or (rating >= 0.5 and rating <= 10 and rating * 2 = trunc(rating * 2))),
  note text not null default '',
  note_spoiler boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index watch_sessions_entry_idx on watch_sessions (entry_id, cycle);
create index watch_sessions_user_finished_idx on watch_sessions (user_id, finished_on desc nulls last);

-- Current and historical episode progress. `cycle` separates a rewatch from the first watch.
create table episode_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references library_entries(id) on delete cascade,
  episode_id uuid not null references episodes(id) on delete restrict,
  cycle int not null default 1,
  watched_at timestamptz not null default now(),
  primary key (entry_id, episode_id, cycle)
);
create index episode_progress_user_watched_idx on episode_progress (user_id, watched_at desc);

create table episode_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references library_entries(id) on delete cascade,
  season_number int,
  episode_id uuid references episodes(id) on delete set null,
  session_id uuid references watch_sessions(id) on delete cascade,
  body text not null check (length(body) <= 20000),
  spoiler boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index episode_notes_entry_idx on episode_notes (entry_id);
create index episode_notes_body_trgm on episode_notes using gin (lower(body) gin_trgm_ops);

create table saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  filters jsonb not null,
  created_at timestamptz not null default now()
);
create unique index saved_views_user_name_uq on saved_views (user_id, lower(name));

create table favorite_people (
  user_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, person_id)
);

create table import_jobs (
  id uuid primary key,          -- client-generated so a retried commit is a no-op
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('csv', 'json')),
  status text not null check (status in ('committed', 'failed')),
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ───────────────────────── updated_at triggers ─────────────────────────

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin
  -- No-op updates (e.g. an idempotent re-save) keep their timestamp.
  if new is not distinct from old then return new; end if;
  new.updated_at = now();
  return new;
end $$;

create trigger titles_updated before update on titles for each row execute function set_updated_at();
create trigger people_updated before update on people for each row execute function set_updated_at();
create trigger profiles_updated before update on profiles for each row execute function set_updated_at();
create trigger library_entries_updated before update on library_entries for each row execute function set_updated_at();
create trigger collections_updated before update on collections for each row execute function set_updated_at();
create trigger watch_sessions_updated before update on watch_sessions for each row execute function set_updated_at();
create trigger episode_notes_updated before update on episode_notes for each row execute function set_updated_at();
