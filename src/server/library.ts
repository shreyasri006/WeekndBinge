import 'server-only';
import { z } from 'zod';
import { STATUSES, type WatchStatus } from '@/lib/config';
import { isValidRating } from '@/lib/rating';
import type { ParsedLibraryFilters } from '@/lib/filters';
import { withUser, type Tx } from './db';
import { HttpError } from './auth';

// ───────────────────────── Types ─────────────────────────

export interface EntryRow {
  id: string;
  titleId: string;
  status: WatchStatus;
  rating: number | null;
  ratedAt: string | null;
  favorite: boolean;
  review: string;
  reviewSpoiler: boolean;
  reviewVersion: number;
  notes: string;
  notesSpoiler: boolean;
  notesVersion: number;
  startedOn: string | null;
  completedOn: string | null;
  currentCycle: number;
  includeSpecials: boolean;
  lastWatchedAt: string | null;
  overrideIsAnime: boolean | null;
  overrideCountries: string[] | null;
  createdAt: string;
  updatedAt: string;
}

export const ENTRY_COLUMNS = (tx: Tx) => tx`
  le.id, le.title_id as "titleId", le.status, le.rating, le.rated_at as "ratedAt", le.favorite,
  le.review, le.review_spoiler as "reviewSpoiler", le.review_version as "reviewVersion",
  le.notes, le.notes_spoiler as "notesSpoiler", le.notes_version as "notesVersion",
  le.started_on as "startedOn", le.completed_on as "completedOn", le.current_cycle as "currentCycle",
  le.include_specials as "includeSpecials", le.last_watched_at as "lastWatchedAt",
  le.override_is_anime as "overrideIsAnime", le.override_countries as "overrideCountries",
  le.created_at as "createdAt", le.updated_at as "updatedAt"`;

export async function getEntry(tx: Tx, userId: string, entryId: string): Promise<EntryRow> {
  const rows = await tx<EntryRow[]>`select ${ENTRY_COLUMNS(tx)} from library_entries le where le.id = ${entryId} and le.user_id = ${userId}`;
  if (!rows[0]) throw new HttpError(404, 'That title is not in your library.');
  return rows[0];
}

export async function getEntryForTitle(tx: Tx, userId: string, titleId: string): Promise<EntryRow | null> {
  const rows = await tx<EntryRow[]>`select ${ENTRY_COLUMNS(tx)} from library_entries le where le.title_id = ${titleId} and le.user_id = ${userId}`;
  return rows[0] ?? null;
}

// ───────────────────────── Save ─────────────────────────

/**
 * Idempotent save. Saving twice returns the same entry; it never creates a duplicate and never
 * changes an existing status, rating, or notes.
 */
export async function saveEntry(
  userId: string,
  titleId: string,
  opts: { status?: WatchStatus } = {},
): Promise<{ entry: EntryRow; created: boolean }> {
  return withUser(userId, async (tx) => {
    const rows = await tx<{ id: string; created: boolean }[]>`
      insert into library_entries (user_id, title_id, status)
      values (${userId}, ${titleId}, ${opts.status ?? 'plan_to_watch'})
      on conflict (user_id, title_id) do update set user_id = excluded.user_id
      returning id, (xmax = 0) as created`;
    const entry = await getEntry(tx, userId, rows[0].id);
    if (rows[0].created && opts.status === 'completed') {
      await tx`insert into watch_sessions (user_id, entry_id, cycle) values (${userId}, ${entry.id}, 1)`;
    }
    return { entry, created: rows[0].created };
  });
}

// ───────────────────────── Update ─────────────────────────

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const entryPatchSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    rating: z.union([z.number(), z.null()]).optional().refine((v) => v === undefined || v === null || isValidRating(v), {
      message: 'Ratings go from 0.5 to 10 in steps of 0.5.',
    }),
    favorite: z.boolean().optional(),
    startedOn: dateStr.nullable().optional(),
    completedOn: dateStr.nullable().optional(),
    includeSpecials: z.boolean().optional(),
    overrideIsAnime: z.boolean().nullable().optional(),
    overrideCountries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(10).nullable().optional(),
  })
  .strict();

export type EntryPatch = z.infer<typeof entryPatchSchema>;

export async function updateEntry(userId: string, entryId: string, patch: EntryPatch) {
  return withUser(userId, async (tx) => {
    const before = await getEntry(tx, userId, entryId);
    const set: Record<string, unknown> = {};
    if (patch.status !== undefined) set.status = patch.status;
    if (patch.rating !== undefined) {
      set.rating = patch.rating;
      set.rated_at = patch.rating === null ? null : new Date().toISOString();
    }
    if (patch.favorite !== undefined) set.favorite = patch.favorite;
    if (patch.startedOn !== undefined) set.started_on = patch.startedOn;
    if (patch.completedOn !== undefined) set.completed_on = patch.completedOn;
    if (patch.includeSpecials !== undefined) set.include_specials = patch.includeSpecials;
    if (patch.overrideIsAnime !== undefined) set.override_is_anime = patch.overrideIsAnime;
    if (patch.overrideCountries !== undefined) {
      set.override_countries = patch.overrideCountries && patch.overrideCountries.length ? patch.overrideCountries : null;
    }
    if (patch.startedOn && (patch.completedOn ?? before.completedOn) && patch.startedOn > (patch.completedOn ?? before.completedOn)!) {
      throw new HttpError(400, 'Start date is after the completion date.');
    }
    if (Object.keys(set).length) {
      await tx`update library_entries set ${tx(set)} where id = ${entryId} and user_id = ${userId}`;
    }

    // Marking completed records a diary entry for the current viewing cycle. The date is only
    // what the user gave us; we never invent one.
    if (patch.status === 'completed' && before.status !== 'completed') {
      const existing = await tx<{ id: string; finished_on: string | null }[]>`
        select id, finished_on from watch_sessions where entry_id = ${entryId} and cycle = ${before.currentCycle}
        order by created_at desc limit 1`;
      const finished = patch.completedOn ?? null;
      if (existing[0]) {
        if (finished && !existing[0].finished_on) {
          await tx`update watch_sessions set finished_on = ${finished} where id = ${existing[0].id}`;
        }
      } else {
        await tx`insert into watch_sessions (user_id, entry_id, cycle, is_rewatch, started_on, finished_on)
                 values (${userId}, ${entryId}, ${before.currentCycle}, ${before.currentCycle > 1}, ${patch.startedOn ?? before.startedOn}, ${finished})`;
      }
      await recomputeLastWatched(tx, entryId);
    } else if (patch.completedOn !== undefined && before.status === 'completed') {
      await tx`update watch_sessions set finished_on = ${patch.completedOn}
               where id = (select id from watch_sessions where entry_id = ${entryId} and cycle = ${before.currentCycle}
                           order by created_at desc limit 1)`;
      await recomputeLastWatched(tx, entryId);
    }
    return getEntry(tx, userId, entryId);
  });
}

export async function recomputeLastWatched(tx: Tx, entryId: string) {
  await tx`
    update library_entries set last_watched_at = greatest(
      (select max(watched_at) from episode_progress where entry_id = ${entryId}),
      (select max(finished_on)::timestamptz from watch_sessions where entry_id = ${entryId})
    ) where id = ${entryId}`;
}

// ───────────────────────── Writing (notes & review) ─────────────────────────

export const textSchema = z.object({
  field: z.enum(['notes', 'review']),
  body: z.string().max(100_000),
  spoiler: z.boolean().optional(),
  baseVersion: z.number().int().min(0),
  force: z.boolean().optional(),
});

/**
 * Optimistic concurrency for writing: the save only applies when the client edited the latest
 * version. Otherwise the server returns 409 with the current text so the user can choose.
 */
export async function saveText(userId: string, entryId: string, input: z.infer<typeof textSchema>) {
  return withUser(userId, async (tx) => {
    const isNotes = input.field === 'notes';
    const rows = isNotes
      ? await tx<{ version: number }[]>`
          update library_entries set notes = ${input.body},
            notes_spoiler = coalesce(${input.spoiler ?? null}, notes_spoiler),
            notes_version = notes_version + 1
          where id = ${entryId} and user_id = ${userId}
            and (notes_version = ${input.baseVersion} or ${input.force ?? false})
          returning notes_version as version`
      : await tx<{ version: number }[]>`
          update library_entries set review = ${input.body},
            review_spoiler = coalesce(${input.spoiler ?? null}, review_spoiler),
            review_version = review_version + 1
          where id = ${entryId} and user_id = ${userId}
            and (review_version = ${input.baseVersion} or ${input.force ?? false})
          returning review_version as version`;
    if (rows[0]) return { version: rows[0].version, savedAt: new Date().toISOString() };
    const current = await getEntry(tx, userId, entryId);
    throw new HttpError(409, 'This was changed on another device.', {
      field: input.field,
      body: isNotes ? current.notes : current.review,
      version: isNotes ? current.notesVersion : current.reviewVersion,
      spoiler: isNotes ? current.notesSpoiler : current.reviewSpoiler,
      updatedAt: current.updatedAt,
    });
  });
}

// ───────────────────────── Tags & collections ─────────────────────────

export async function upsertTags(tx: Tx, userId: string, names: string[]): Promise<string[]> {
  const clean = [...new Map(names.map((n) => n.trim()).filter(Boolean).map((n) => [n.toLowerCase(), n.slice(0, 60)])).values()];
  if (!clean.length) return [];
  await tx`insert into tags ${tx(clean.map((name) => ({ user_id: userId, name })), 'user_id', 'name')}
           on conflict (user_id, lower(name)) do nothing`;
  const rows = await tx<{ id: string }[]>`
    select id from tags where user_id = ${userId} and lower(name) = any(${clean.map((n) => n.toLowerCase())}::text[])`;
  return rows.map((r) => r.id);
}

export async function setEntryTags(userId: string, entryId: string, names: string[]) {
  return withUser(userId, async (tx) => {
    await getEntry(tx, userId, entryId);
    const ids = await upsertTags(tx, userId, names);
    await tx`delete from entry_tags where entry_id = ${entryId} and user_id = ${userId}`;
    if (ids.length) {
      await tx`insert into entry_tags ${tx(ids.map((tag_id) => ({ entry_id: entryId, tag_id, user_id: userId })), 'entry_id', 'tag_id', 'user_id')}`;
    }
    await tx`update library_entries set updated_at = now() where id = ${entryId}`;
    return tx<{ id: string; name: string }[]>`
      select t.id, t.name from entry_tags et join tags t on t.id = et.tag_id where et.entry_id = ${entryId} order by lower(t.name)`;
  });
}

export async function setEntryCollections(userId: string, entryId: string, collectionIds: string[]) {
  return withUser(userId, async (tx) => {
    await getEntry(tx, userId, entryId);
    const owned = collectionIds.length
      ? await tx<{ id: string }[]>`select id from collections where user_id = ${userId} and id = any(${collectionIds}::uuid[])`
      : [];
    await tx`delete from collection_items where entry_id = ${entryId} and user_id = ${userId}
             and not (collection_id = any(${owned.map((o) => o.id)}::uuid[]))`;
    for (const { id } of owned) {
      await tx`insert into collection_items (collection_id, entry_id, user_id, position)
               values (${id}, ${entryId}, ${userId}, (select coalesce(max(position), 0) + 1 from collection_items where collection_id = ${id}))
               on conflict (collection_id, entry_id) do nothing`;
    }
    return tx<{ id: string; name: string }[]>`
      select c.id, c.name from collection_items ci join collections c on c.id = ci.collection_id
      where ci.entry_id = ${entryId} order by lower(c.name)`;
  });
}

// ───────────────────────── Bulk ─────────────────────────

export const bulkSchema = z.object({
  entryIds: z.array(z.string().uuid()).min(1).max(500),
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('status'), status: z.enum(STATUSES) }),
    z.object({ type: z.literal('favorite'), favorite: z.boolean() }),
    z.object({ type: z.literal('addTag'), name: z.string().trim().min(1).max(60) }),
    z.object({ type: z.literal('removeTag'), tagId: z.string().uuid() }),
    z.object({ type: z.literal('addToCollection'), collectionId: z.string().uuid() }),
    z.object({ type: z.literal('removeFromCollection'), collectionId: z.string().uuid() }),
  ]),
});

export async function bulkUpdate(userId: string, input: z.infer<typeof bulkSchema>) {
  return withUser(userId, async (tx) => {
    const owned = await tx<{ id: string; status: WatchStatus; current_cycle: number }[]>`
      select id, status, current_cycle from library_entries where user_id = ${userId} and id = any(${input.entryIds}::uuid[])`;
    const ids = owned.map((o) => o.id);
    if (!ids.length) return { updated: 0 };
    const a = input.action;
    switch (a.type) {
      case 'status': {
        await tx`update library_entries set status = ${a.status} where id = any(${ids}::uuid[])`;
        if (a.status === 'completed') {
          for (const o of owned.filter((o) => o.status !== 'completed')) {
            await tx`insert into watch_sessions (user_id, entry_id, cycle, is_rewatch)
                     select ${userId}, ${o.id}, ${o.current_cycle}, ${o.current_cycle > 1}
                     where not exists (select 1 from watch_sessions where entry_id = ${o.id} and cycle = ${o.current_cycle})`;
          }
        }
        break;
      }
      case 'favorite':
        await tx`update library_entries set favorite = ${a.favorite} where id = any(${ids}::uuid[])`;
        break;
      case 'addTag': {
        const [tagId] = await upsertTags(tx, userId, [a.name]);
        await tx`insert into entry_tags (entry_id, tag_id, user_id)
                 select unnest(${ids}::uuid[]), ${tagId}, ${userId} on conflict do nothing`;
        await tx`update library_entries set updated_at = now() where id = any(${ids}::uuid[])`;
        break;
      }
      case 'removeTag':
        await tx`delete from entry_tags where user_id = ${userId} and tag_id = ${a.tagId} and entry_id = any(${ids}::uuid[])`;
        break;
      case 'addToCollection': {
        const c = await tx`select 1 from collections where id = ${a.collectionId} and user_id = ${userId}`;
        if (!c.length) throw new HttpError(404, 'Collection not found.');
        await tx`insert into collection_items (collection_id, entry_id, user_id)
                 select ${a.collectionId}, unnest(${ids}::uuid[]), ${userId} on conflict do nothing`;
        break;
      }
      case 'removeFromCollection':
        await tx`delete from collection_items where user_id = ${userId} and collection_id = ${a.collectionId} and entry_id = any(${ids}::uuid[])`;
        break;
    }
    return { updated: ids.length };
  });
}

// ───────────────────────── Library listing ─────────────────────────

export interface LibraryItem {
  entryId: string;
  titleId: string;
  key: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  releaseDate: string | null;
  kind: 'movie' | 'tv';
  posterPath: string | null;
  source: string;
  status: WatchStatus;
  rating: number | null;
  favorite: boolean;
  notesExcerpt: string | null;
  notesSpoiler: boolean;
  reviewExcerpt: string | null;
  reviewSpoiler: boolean;
  countries: string[];
  originalLanguage: string | null;
  isAnime: boolean;
  tags: { id: string; name: string }[];
  createdAt: string;
  updatedAt: string;
  lastWatchedAt: string | null;
  progress: { watched: number; aired: number; total: number } | null;
  matched: ('title' | 'notes' | 'review' | 'tag' | 'episode_notes' | 'diary')[];
  matchSnippet: string | null;
}

function escapeLike(s: string) {
  return s.toLowerCase().replace(/[%_\\]/g, '\\$&');
}

function andAll(tx: Tx, parts: ReturnType<Tx>[]) {
  return parts.reduce((acc, p) => tx`${acc} and ${p}`);
}

function excerpt(text: string, max = 160): string | null {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function snippetAround(text: string, q: string, radius = 70): string | null {
  const flat = text.replace(/\s+/g, ' ');
  const i = flat.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return null;
  const start = Math.max(0, i - radius);
  const end = Math.min(flat.length, i + q.length + radius);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`;
}

export async function listLibrary(userId: string, f: ParsedLibraryFilters, today: string) {
  return withUser(userId, async (tx) => {
    const where: ReturnType<Tx>[] = [tx`le.user_id = ${userId}`];
    const q = f.q?.trim();
    const like = q ? `%${escapeLike(q)}%` : null;

    if (f.kinds?.length) where.push(tx`t.kind = any(${f.kinds}::text[])`);
    if (f.countries?.length) where.push(tx`eff.countries && ${f.countries}::text[]`);
    if (f.languages?.length) where.push(tx`t.original_language = any(${f.languages}::text[])`);
    if (f.anime === 'only') where.push(tx`coalesce(le.override_is_anime, t.is_anime)`);
    if (f.anime === 'exclude') where.push(tx`not coalesce(le.override_is_anime, t.is_anime)`);
    if (f.animation === 'only') where.push(tx`(t.is_animation or coalesce(le.override_is_anime, false))`);
    if (f.animation === 'exclude') where.push(tx`not (t.is_animation or coalesce(le.override_is_anime, false))`);
    if (f.genres?.length) {
      where.push(tx`exists (select 1 from title_genres tg join genres g on g.id = tg.genre_id
                            where tg.title_id = t.id and (tg.genre_id = any(${f.genres}::text[]) or g.name = any(${f.genres}::text[])))`);
    }
    if (f.statuses?.length) where.push(tx`le.status = any(${f.statuses}::text[])`);
    // A rating range only matches rated titles; unrated titles are never treated as 0.
    if (f.ratingMin !== undefined) where.push(tx`le.rating >= ${f.ratingMin}`);
    if (f.ratingMax !== undefined) where.push(tx`le.rating <= ${f.ratingMax}`);
    if (f.rated === 'rated') where.push(tx`le.rating is not null`);
    if (f.rated === 'unrated') where.push(tx`le.rating is null`);
    if (f.favorite === true) where.push(tx`le.favorite`);
    if (f.favorite === false) where.push(tx`not le.favorite`);
    if (f.tags?.length) where.push(tx`exists (select 1 from entry_tags et where et.entry_id = le.id and et.tag_id = any(${f.tags}::uuid[]))`);
    if (f.collections?.length) {
      where.push(tx`exists (select 1 from collection_items ci where ci.entry_id = le.id and ci.collection_id = any(${f.collections}::uuid[]))`);
    }
    if (f.yearFrom !== undefined) where.push(tx`t.release_year >= ${f.yearFrom}`);
    if (f.yearTo !== undefined) where.push(tx`t.release_year <= ${f.yearTo}`);
    if (f.watchedFrom || f.watchedTo) {
      const from = f.watchedFrom ?? '0001-01-01';
      const to = f.watchedTo ?? '9999-12-31';
      where.push(tx`(exists (select 1 from watch_sessions ws where ws.entry_id = le.id and ws.finished_on between ${from} and ${to})
                     or exists (select 1 from episode_progress ep where ep.entry_id = le.id and ep.watched_at::date between ${from} and ${to}))`);
    }
    if (f.hasNotes === true) {
      where.push(tx`(btrim(le.notes) <> '' or btrim(le.review) <> ''
                     or exists (select 1 from episode_notes en where en.entry_id = le.id)
                     or exists (select 1 from watch_sessions ws where ws.entry_id = le.id and btrim(ws.note) <> ''))`);
    }
    if (f.hasNotes === false) {
      where.push(tx`(btrim(le.notes) = '' and btrim(le.review) = ''
                     and not exists (select 1 from episode_notes en where en.entry_id = le.id)
                     and not exists (select 1 from watch_sessions ws where ws.entry_id = le.id and btrim(ws.note) <> ''))`);
    }
    if (like) {
      where.push(tx`(m.title_match or m.notes_match or m.review_match or m.tag_match or m.episode_notes_match or m.diary_match)`);
    }

    const dir = tx.unsafe(f.dir === 'asc' ? 'asc' : 'desc');
    const order = (() => {
      switch (f.sort) {
        case 'rating': return tx`le.rating ${dir} nulls last, le.updated_at desc`;
        case 'watched': return tx`le.last_watched_at ${dir} nulls last, le.updated_at desc`;
        case 'updated': return tx`le.updated_at ${dir}`;
        case 'title': return tx`lower(t.display_title) ${dir}, t.release_date asc nulls last`;
        case 'release': return tx`t.release_date ${dir} nulls last, lower(t.display_title) asc`;
        default: return tx`le.created_at ${dir}`;
      }
    })();

    const matchLateral = like
      ? tx`lateral (select
            (lower(t.display_title) like ${like} or lower(coalesce(t.original_title, '')) like ${like}
              or exists (select 1 from title_alt_titles a where a.title_id = t.id and lower(a.title) like ${like})) as title_match,
            lower(le.notes) like ${like} as notes_match,
            lower(le.review) like ${like} as review_match,
            exists (select 1 from entry_tags et join tags tg on tg.id = et.tag_id where et.entry_id = le.id and lower(tg.name) like ${like}) as tag_match,
            exists (select 1 from episode_notes en where en.entry_id = le.id and lower(en.body) like ${like}) as episode_notes_match,
            exists (select 1 from watch_sessions ws where ws.entry_id = le.id and lower(ws.note) like ${like}) as diary_match
          ) m`
      : tx`lateral (select false as title_match, false as notes_match, false as review_match, false as tag_match,
                           false as episode_notes_match, false as diary_match) m`;

    const offset = (f.page - 1) * f.pageSize;
    const rows = await tx<(Omit<LibraryItem, 'notesExcerpt' | 'reviewExcerpt' | 'matched' | 'matchSnippet' | 'progress'> & {
      notes: string; review: string; total: number; titleMatch: boolean; notesMatch: boolean; reviewMatch: boolean;
      tagMatch: boolean; episodeNotesMatch: boolean; diaryMatch: boolean; watchedEps: number | null; airedEps: number | null; totalEps: number | null;
    })[]>`
      select le.id as "entryId", t.id as "titleId",
             coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
             t.display_title as title, t.original_title as "originalTitle", t.release_year as year,
             t.release_date as "releaseDate", t.kind, t.poster_path as "posterPath", t.source,
             le.status, le.rating, le.favorite, left(le.notes, 4000) as notes, le.notes_spoiler as "notesSpoiler",
             left(le.review, 2000) as review, le.review_spoiler as "reviewSpoiler",
             eff.countries, t.original_language as "originalLanguage",
             coalesce(le.override_is_anime, t.is_anime) as "isAnime",
             coalesce((select json_agg(json_build_object('id', tg.id, 'name', tg.name) order by lower(tg.name))
                       from entry_tags et join tags tg on tg.id = et.tag_id where et.entry_id = le.id), '[]'::json) as tags,
             le.created_at as "createdAt", le.updated_at as "updatedAt", le.last_watched_at as "lastWatchedAt",
             case when t.kind = 'tv' then (
               select count(*)::int from episode_progress ep join episodes e on e.id = ep.episode_id
               where ep.entry_id = le.id and ep.cycle = le.current_cycle and (e.season_number > 0 or le.include_specials)
             ) end as "watchedEps",
             case when t.kind = 'tv' then (
               select count(*)::int from episodes e where e.title_id = t.id and (e.season_number > 0 or le.include_specials)
                 and e.air_date is not null and e.air_date <= ${today}
             ) end as "airedEps",
             case when t.kind = 'tv' then coalesce(
               (select sum(s.episode_count)::int from seasons s where s.title_id = t.id and (s.season_number > 0 or le.include_specials)),
               t.number_of_episodes) end as "totalEps",
             m.title_match as "titleMatch", m.notes_match as "notesMatch", m.review_match as "reviewMatch",
             m.tag_match as "tagMatch", m.episode_notes_match as "episodeNotesMatch", m.diary_match as "diaryMatch",
             count(*) over()::int as total
      from library_entries le
      join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      cross join lateral (
        select coalesce(le.override_countries,
          (select coalesce(array_agg(tc.country_code) filter (where tc.role = 'origin'),
                           array_agg(tc.country_code) filter (where tc.role = 'production'))
           from title_countries tc where tc.title_id = t.id),
          '{}'::text[]) as countries
      ) eff
      cross join ${matchLateral}
      where ${andAll(tx, where)}
      order by ${order}
      limit ${f.pageSize} offset ${offset}`;

    const total = rows[0]?.total ?? 0;
    const items: LibraryItem[] = rows.map((r) => {
      const matched: LibraryItem['matched'] = [];
      if (r.titleMatch) matched.push('title');
      if (r.notesMatch) matched.push('notes');
      if (r.reviewMatch) matched.push('review');
      if (r.tagMatch) matched.push('tag');
      if (r.episodeNotesMatch) matched.push('episode_notes');
      if (r.diaryMatch) matched.push('diary');
      let matchSnippet: string | null = null;
      if (q && r.notesMatch && !r.notesSpoiler) matchSnippet = snippetAround(r.notes, q);
      else if (q && r.reviewMatch && !r.reviewSpoiler) matchSnippet = snippetAround(r.review, q);
      return {
        entryId: r.entryId, titleId: r.titleId, key: r.key, title: r.title, originalTitle: r.originalTitle,
        year: r.year, releaseDate: r.releaseDate, kind: r.kind, posterPath: r.posterPath, source: r.source,
        status: r.status, rating: r.rating, favorite: r.favorite,
        notesExcerpt: excerpt(r.notes), notesSpoiler: r.notesSpoiler,
        reviewExcerpt: excerpt(r.review), reviewSpoiler: r.reviewSpoiler,
        countries: r.countries ?? [], originalLanguage: r.originalLanguage, isAnime: r.isAnime,
        tags: r.tags, createdAt: r.createdAt, updatedAt: r.updatedAt, lastWatchedAt: r.lastWatchedAt,
        progress: r.kind === 'tv' ? { watched: r.watchedEps ?? 0, aired: r.airedEps ?? 0, total: r.totalEps ?? 0 } : null,
        matched, matchSnippet,
      };
    });
    return { items, total, page: f.page, pageSize: f.pageSize };
  });
}

// ───────────────────────── Facets ─────────────────────────

export async function libraryFacets(userId: string) {
  return withUser(userId, async (tx) => {
    const [countries, languages, genres, tags, collections, years, counts] = await Promise.all([
      tx<{ code: string; name: string; count: number }[]>`
        select c.code, c.name, count(distinct le.id)::int as count
        from library_entries le
        cross join lateral (
          select unnest(coalesce(le.override_countries,
            (select coalesce(array_agg(tc.country_code) filter (where tc.role = 'origin'),
                             array_agg(tc.country_code) filter (where tc.role = 'production'))
             from title_countries tc where tc.title_id = le.title_id), '{}'::text[])) as code
        ) eff
        join countries c on c.code = eff.code
        where le.user_id = ${userId}
        group by c.code, c.name order by count desc, c.name`,
      tx<{ code: string; name: string; count: number }[]>`
        select l.code, l.name, count(*)::int as count
        from library_entries le join titles t on t.id = le.title_id join languages l on l.code = t.original_language
        where le.user_id = ${userId} group by l.code, l.name order by count desc, l.name`,
      tx<{ name: string; count: number }[]>`
        select g.name, count(distinct le.id)::int as count
        from library_entries le join title_genres tg on tg.title_id = le.title_id join genres g on g.id = tg.genre_id
        where le.user_id = ${userId} group by g.name order by count desc, g.name`,
      tx<{ id: string; name: string; count: number }[]>`
        select t.id, t.name, count(et.entry_id)::int as count from tags t left join entry_tags et on et.tag_id = t.id
        where t.user_id = ${userId} group by t.id order by lower(t.name)`,
      tx<{ id: string; name: string; count: number }[]>`
        select c.id, c.name, count(ci.entry_id)::int as count from collections c left join collection_items ci on ci.collection_id = c.id
        where c.user_id = ${userId} group by c.id order by lower(c.name)`,
      tx<{ min: number | null; max: number | null }[]>`
        select min(t.release_year) as min, max(t.release_year) as max
        from library_entries le join titles t on t.id = le.title_id where le.user_id = ${userId}`,
      tx<{ total: number; unknown_country: number; unknown_language: number }[]>`
        select count(*)::int as total,
          count(*) filter (where le.override_countries is null and not exists (select 1 from title_countries tc where tc.title_id = le.title_id))::int as unknown_country,
          count(*) filter (where t.original_language is null)::int as unknown_language
        from library_entries le join titles t on t.id = le.title_id where le.user_id = ${userId}`,
    ]);
    return { countries, languages, genres, tags, collections, years: years[0], counts: counts[0] };
  });
}
