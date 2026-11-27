-- Row-level security. The app server runs every user request inside a transaction that
-- switches to the `authenticated` role with the user's id in request.jwt.claims, so these
-- policies apply in addition to the explicit user_id filters in application queries.
-- Supabase's PostgREST endpoint is also covered: anon gets nothing, authenticated gets only its rows.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- Catalog: readable by signed-in users, written only by the server (table owner).
grant select on countries, languages, genres, titles, title_identities, title_countries,
  title_languages, title_genres, title_alt_titles, people, credits, seasons, episodes
  to authenticated;
revoke insert, update, delete on countries, languages, genres, titles, title_identities, title_countries,
  title_languages, title_genres, title_alt_titles, people, credits, seasons, episodes
  from authenticated;

-- Operational tables: server only.
revoke all on provider_cache, provider_requests, rate_limits from authenticated;

-- User data.
grant select, insert, update, delete on profiles, library_entries, tags, entry_tags, collections,
  collection_items, watch_sessions, episode_progress, episode_notes, saved_views, favorite_people,
  import_jobs
  to authenticated;

alter table countries enable row level security;
alter table languages enable row level security;
alter table genres enable row level security;
alter table titles enable row level security;
alter table title_identities enable row level security;
alter table title_countries enable row level security;
alter table title_languages enable row level security;
alter table title_genres enable row level security;
alter table title_alt_titles enable row level security;
alter table people enable row level security;
alter table credits enable row level security;
alter table seasons enable row level security;
alter table episodes enable row level security;
alter table provider_cache enable row level security;
alter table provider_requests enable row level security;
alter table rate_limits enable row level security;
alter table profiles enable row level security;
alter table library_entries enable row level security;
alter table tags enable row level security;
alter table entry_tags enable row level security;
alter table collections enable row level security;
alter table collection_items enable row level security;
alter table watch_sessions enable row level security;
alter table episode_progress enable row level security;
alter table episode_notes enable row level security;
alter table saved_views enable row level security;
alter table favorite_people enable row level security;
alter table import_jobs enable row level security;

-- A title is visible when it's shared provider data, or a manual title you created.
create or replace function title_visible(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from titles where id = t and (owner_user_id is null or owner_user_id = auth.uid())
  )
$$;

create policy catalog_read on countries for select to authenticated using (true);
create policy catalog_read on languages for select to authenticated using (true);
create policy catalog_read on genres for select to authenticated using (true);
create policy catalog_read on people for select to authenticated using (true);
create policy titles_read on titles for select to authenticated
  using (owner_user_id is null or owner_user_id = auth.uid());
create policy identities_read on title_identities for select to authenticated using (title_visible(title_id));
create policy title_countries_read on title_countries for select to authenticated using (title_visible(title_id));
create policy title_languages_read on title_languages for select to authenticated using (title_visible(title_id));
create policy title_genres_read on title_genres for select to authenticated using (title_visible(title_id));
create policy title_alt_read on title_alt_titles for select to authenticated using (title_visible(title_id));
create policy credits_read on credits for select to authenticated using (title_visible(title_id));
create policy seasons_read on seasons for select to authenticated using (title_visible(title_id));
create policy episodes_read on episodes for select to authenticated using (title_visible(title_id));

create policy own_profile on profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy own_entries on library_entries for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and title_visible(title_id));

create or replace function owns_entry(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from library_entries where id = e and user_id = auth.uid())
$$;

create policy own_tags on tags for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_entry_tags on entry_tags for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid() and owns_entry(entry_id)
    and exists (select 1 from tags where tags.id = tag_id and tags.user_id = auth.uid())
  );

create policy own_collections on collections for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_collection_items on collection_items for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid() and owns_entry(entry_id)
    and exists (select 1 from collections c where c.id = collection_id and c.user_id = auth.uid())
  );

create policy own_sessions on watch_sessions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and owns_entry(entry_id));

create policy own_progress on episode_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and owns_entry(entry_id));

create policy own_episode_notes on episode_notes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and owns_entry(entry_id));

create policy own_saved_views on saved_views for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_favorite_people on favorite_people for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_imports on import_jobs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant execute on function title_visible(uuid) to authenticated;
grant execute on function owns_entry(uuid) to authenticated;
