import 'server-only';
import { z } from 'zod';
import { withUser, withService, db } from './db';
import { HttpError } from './auth';
import { libraryFilterSchema } from '@/lib/filters';
import { countryName, languageName } from '@/lib/classification';
import { getEntry } from './library';
import { resolveTitleKey } from './catalog';

// ───────────────────────── Collections ─────────────────────────

export const collectionSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional(),
});

export async function listCollections(userId: string) {
  return withUser(userId, (tx) => tx<{ id: string; name: string; description: string; count: number; posters: (string | null)[]; keys: string[]; titles: string[]; updatedAt: string }[]>`
    select c.id, c.name, c.description, c.updated_at as "updatedAt",
           count(ci.entry_id)::int as count,
           coalesce((array_agg(t.poster_path order by ci.position, ci.added_at))[1:4], '{}') as posters,
           coalesce((array_agg(t.display_title order by ci.position, ci.added_at))[1:4], '{}') as titles,
           coalesce((array_agg(coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) order by ci.position, ci.added_at))[1:4], '{}') as keys
    from collections c
    left join collection_items ci on ci.collection_id = c.id
    left join library_entries le on le.id = ci.entry_id
    left join titles t on t.id = le.title_id
    left join title_identities ti on ti.title_id = t.id and ti.is_primary
    where c.user_id = ${userId}
    group by c.id
    order by c.updated_at desc`);
}

export async function createCollection(userId: string, input: z.infer<typeof collectionSchema>) {
  return withUser(userId, async (tx) => {
    const existing = await tx<{ id: string }[]>`select id from collections where user_id = ${userId} and lower(name) = lower(${input.name})`;
    if (existing[0]) return { id: existing[0].id, created: false };
    const [row] = await tx<{ id: string }[]>`
      insert into collections (user_id, name, description) values (${userId}, ${input.name}, ${input.description ?? ''}) returning id`;
    return { id: row.id, created: true };
  });
}

export async function updateCollection(userId: string, id: string, input: Partial<z.infer<typeof collectionSchema>>) {
  return withUser(userId, async (tx) => {
    const set: Record<string, unknown> = {};
    if (input.name !== undefined) set.name = input.name;
    if (input.description !== undefined) set.description = input.description;
    if (!Object.keys(set).length) return { ok: true };
    const rows = await tx`update collections set ${tx(set)} where id = ${id} and user_id = ${userId} returning id`;
    if (!rows.length) throw new HttpError(404, 'Collection not found.');
    return { ok: true };
  });
}

export async function deleteCollection(userId: string, id: string) {
  return withUser(userId, async (tx) => {
    await tx`delete from collections where id = ${id} and user_id = ${userId}`;
    return { ok: true };
  });
}

// ───────────────────────── Tags ─────────────────────────

export async function listTags(userId: string) {
  return withUser(userId, (tx) => tx<{ id: string; name: string; count: number }[]>`
    select t.id, t.name, count(et.entry_id)::int as count from tags t left join entry_tags et on et.tag_id = t.id
    where t.user_id = ${userId} group by t.id order by lower(t.name)`);
}

export async function renameTag(userId: string, id: string, name: string) {
  return withUser(userId, async (tx) => {
    await tx`update tags set name = ${name.trim().slice(0, 60)} where id = ${id} and user_id = ${userId}`;
    return { ok: true };
  });
}

export async function deleteTag(userId: string, id: string) {
  return withUser(userId, async (tx) => {
    await tx`delete from tags where id = ${id} and user_id = ${userId}`;
    return { ok: true };
  });
}

// ───────────────────────── Saved views ─────────────────────────

export const savedViewSchema = z.object({
  name: z.string().trim().min(1).max(60),
  filters: libraryFilterSchema.partial().omit({ page: true, pageSize: true }),
});

export async function listSavedViews(userId: string) {
  return withUser(userId, (tx) => tx<{ id: string; name: string; filters: Record<string, unknown> }[]>`
    select id, name, filters from saved_views where user_id = ${userId} order by created_at`);
}

export async function createSavedView(userId: string, input: { name: string; filters: Record<string, unknown> }) {
  return withUser(userId, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into saved_views (user_id, name, filters) values (${userId}, ${input.name}, ${tx.json(input.filters as never)})
      on conflict (user_id, lower(name)) do update set filters = excluded.filters
      returning id`;
    return row;
  });
}

export async function deleteSavedView(userId: string, id: string) {
  return withUser(userId, async (tx) => {
    await tx`delete from saved_views where id = ${id} and user_id = ${userId}`;
    return { ok: true };
  });
}

// ───────────────────────── Favorite people ─────────────────────────

export async function setFavoritePerson(userId: string, personKey: string, favorite: boolean) {
  const m = personKey.match(/^(tmdb|demo)-(.+)$/);
  if (!m) throw new HttpError(404, 'Person not found.');
  const people = await db()<{ id: string }[]>`select id from people where provider = ${m[1]} and external_id = ${m[2]}`;
  if (!people[0]) throw new HttpError(404, 'Open this person once before adding them to favorites.');
  return withUser(userId, async (tx) => {
    if (favorite) {
      await tx`insert into favorite_people (user_id, person_id) values (${userId}, ${people[0].id}) on conflict do nothing`;
    } else {
      await tx`delete from favorite_people where user_id = ${userId} and person_id = ${people[0].id}`;
    }
    return { favorite };
  });
}

export async function listFavoritePeople(userId: string) {
  return withUser(userId, (tx) => tx<{ key: string; name: string; profilePath: string | null; department: string | null; inLibrary: number }[]>`
    select p.provider || '-' || p.external_id as key, p.name, p.profile_path as "profilePath",
           p.known_for_department as department,
           (select count(distinct le.id)::int from credits c join library_entries le on le.title_id = c.title_id and le.user_id = ${userId}
            where c.person_id = p.id) as "inLibrary"
    from favorite_people fp join people p on p.id = fp.person_id
    where fp.user_id = ${userId} order by fp.created_at desc`);
}

// ───────────────────────── Diary ─────────────────────────

export async function getDiary(userId: string, opts: { year?: number }) {
  return withUser(userId, async (tx) => {
    const yearFilter = opts.year
      ? tx`and (ws.finished_on between ${`${opts.year}-01-01`} and ${`${opts.year}-12-31`})`
      : tx``;
    const sessions = await tx<{
      id: string; entryId: string; key: string; title: string; year: number | null; kind: string; posterPath: string | null;
      cycle: number; isRewatch: boolean; startedOn: string | null; finishedOn: string | null; rating: number | null;
      note: string; noteSpoiler: boolean; createdAt: string; currentRating: number | null; status: string; episodesWatched: number;
    }[]>`
      select ws.id, le.id as "entryId", coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
             t.display_title as title, t.release_year as year, t.kind, t.poster_path as "posterPath",
             ws.cycle, ws.is_rewatch as "isRewatch", ws.started_on as "startedOn", ws.finished_on as "finishedOn",
             ws.rating, ws.note, ws.note_spoiler as "noteSpoiler", ws.created_at as "createdAt",
             le.rating as "currentRating", le.status,
             (select count(*)::int from episode_progress ep where ep.entry_id = le.id and ep.cycle = ws.cycle) as "episodesWatched"
      from watch_sessions ws
      join library_entries le on le.id = ws.entry_id
      join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where ws.user_id = ${userId} ${yearFilter}
      order by ws.finished_on desc nulls last, ws.created_at desc
      limit 500`;
    const episodeDays = await tx<{ day: string; entryId: string; key: string; title: string; posterPath: string | null; episodes: number; first: string; last: string }[]>`
      select (ep.watched_at at time zone 'UTC')::date::text as day, le.id as "entryId",
             coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
             t.display_title as title, t.poster_path as "posterPath", count(*)::int as episodes,
             min('S' || e.season_number || 'E' || e.episode_number) as first, max('S' || e.season_number || 'E' || e.episode_number) as last
      from episode_progress ep
      join episodes e on e.id = ep.episode_id
      join library_entries le on le.id = ep.entry_id
      join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where ep.user_id = ${userId}
        ${opts.year ? tx`and extract(year from ep.watched_at) = ${opts.year}` : tx``}
      group by 1, le.id, ti.provider, ti.media_type, ti.external_id, t.id
      order by 1 desc
      limit 200`;
    return { sessions, episodeDays };
  });
}

// ───────────────────────── Manual titles ─────────────────────────

export const manualTitleSchema = z.object({
  kind: z.enum(['movie', 'tv']),
  title: z.string().trim().min(1).max(300),
  originalTitle: z.string().trim().max(300).optional(),
  year: z.number().int().min(1870).max(2100).nullable().optional(),
  originalLanguage: z.string().regex(/^[a-z]{2,3}$/).nullable().optional(),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(8).optional(),
  runtime: z.number().int().min(1).max(1000).nullable().optional(),
  seasons: z.array(z.object({ number: z.number().int().min(0).max(200), episodes: z.number().int().min(0).max(2000) })).max(100).optional(),
  overview: z.string().trim().max(4000).optional(),
  isAnime: z.boolean().optional(),
  isAnimation: z.boolean().optional(),
});

/**
 * Manual entry for titles the provider doesn't have. Manual titles are private to their creator
 * and can later be linked to a catalog title without losing personal history.
 */
export async function createManualTitle(userId: string, input: z.infer<typeof manualTitleSchema>) {
  return withService(async (tx) => {
    if (input.originalLanguage) {
      await tx`insert into languages (code, name) values (${input.originalLanguage}, ${languageName(input.originalLanguage)}) on conflict do nothing`;
    }
    for (const c of input.countries ?? []) {
      await tx`insert into countries (code, name) values (${c}, ${countryName(c)}) on conflict do nothing`;
    }
    const totalEpisodes = input.seasons?.filter((s) => s.number > 0).reduce((a, s) => a + s.episodes, 0) ?? null;
    const [t] = await tx<{ id: string }[]>`
      insert into titles (kind, source, owner_user_id, display_title, original_title, original_language, overview,
                          release_date, runtime_minutes, is_animation, is_anime, anime_basis, number_of_seasons, number_of_episodes, details_fetched_at)
      values (${input.kind}, 'manual', ${userId}, ${input.title}, ${input.originalTitle || null}, ${input.originalLanguage ?? null},
              ${input.overview || null}, ${input.year ? `${input.year}-01-01` : null}, ${input.kind === 'movie' ? input.runtime ?? null : null},
              ${Boolean(input.isAnimation || input.isAnime)}, ${Boolean(input.isAnime)}, ${input.isAnime ? 'Set by you' : null},
              ${input.seasons?.filter((s) => s.number > 0).length ?? null}, ${totalEpisodes}, now())
      returning id`;
    for (const c of input.countries ?? []) {
      await tx`insert into title_countries (title_id, country_code, role) values (${t.id}, ${c}, 'origin') on conflict do nothing`;
    }
    if (input.originalLanguage) {
      await tx`insert into title_languages (title_id, language_code, role) values (${t.id}, ${input.originalLanguage}, 'original') on conflict do nothing`;
    }
    for (const s of input.seasons ?? []) {
      const [season] = await tx<{ id: string }[]>`
        insert into seasons (title_id, season_number, name, episode_count, episodes_fetched_at)
        values (${t.id}, ${s.number}, ${s.number === 0 ? 'Specials' : `Season ${s.number}`}, ${s.episodes}, now()) returning id`;
      if (s.episodes > 0) {
        // Air dates are unknown for manual episodes; they're treated as available because the user added them.
        const rows = Array.from({ length: s.episodes }, (_, i) => ({
          title_id: t.id, season_id: season.id, season_number: s.number, episode_number: i + 1, name: `Episode ${i + 1}`,
          air_date: '1900-01-01',
        }));
        await tx`insert into episodes ${tx(rows, 'title_id', 'season_id', 'season_number', 'episode_number', 'name', 'air_date')}`;
      }
    }
    return { titleId: t.id };
  });
}

/** Re-point a manual entry at a catalog title. Episode progress is remapped by season/episode number. */
export async function linkManualEntry(userId: string, entryId: string, targetKey: string, opts: { discardUnmatched?: boolean }) {
  const target = await resolveTitleKey(targetKey);
  if (!target) throw new HttpError(404, 'Catalog title not found.');
  return withUser(userId, async (tx) => {
    const entry = await getEntry(tx, userId, entryId);
    const [src] = await tx<{ source: string; kind: string }[]>`select source, kind from titles where id = ${entry.titleId}`;
    if (src.source !== 'manual') throw new HttpError(400, 'Only manual entries can be linked.');
    const clash = await tx`select 1 from library_entries where user_id = ${userId} and title_id = ${target.titleId}`;
    if (clash.length) throw new HttpError(409, 'That title is already in your library. Remove one of them first.');
    const progress = await tx<{ episode_id: string; cycle: number; watched_at: string; season_number: number; episode_number: number; target_id: string | null }[]>`
      select ep.episode_id, ep.cycle, ep.watched_at, e.season_number, e.episode_number,
             (select te.id from episodes te where te.title_id = ${target.titleId} and te.season_number = e.season_number and te.episode_number = e.episode_number) as target_id
      from episode_progress ep join episodes e on e.id = ep.episode_id where ep.entry_id = ${entryId}`;
    const unmatched = progress.filter((p) => !p.target_id);
    if (unmatched.length && !opts.discardUnmatched) {
      throw new HttpError(409, `${unmatched.length} watched episodes have no match in the catalog title.`, { unmatched: unmatched.length });
    }
    await tx`delete from episode_progress where entry_id = ${entryId}`;
    await tx`update library_entries set title_id = ${target.titleId} where id = ${entryId}`;
    await tx`update episode_notes set episode_id = null where entry_id = ${entryId}`;
    const matched = progress.filter((p) => p.target_id);
    if (matched.length) {
      await tx`insert into episode_progress ${tx(matched.map((p) => ({ user_id: userId, entry_id: entryId, episode_id: p.target_id!, cycle: p.cycle, watched_at: p.watched_at })), 'user_id', 'entry_id', 'episode_id', 'cycle', 'watched_at')}
               on conflict do nothing`;
    }
    return { titleId: target.titleId, remapped: matched.length, discarded: unmatched.length };
  });
}
