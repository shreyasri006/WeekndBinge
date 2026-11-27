import 'server-only';
import { z } from 'zod';
import { APP_NAME, STATUSES } from '@/lib/config';
import { isValidRating } from '@/lib/rating';
import { withUser, db, type Tx } from './db';
import { HttpError } from './auth';
import { ensureAllSeasons, ensureProviderTitle, titleKey } from './catalog';
import { isProviderId, primaryProvider } from './providers';
import { normalizeForSearch } from './providers/demo';
import { createManualTitle } from './personal';
import { recomputeLastWatched, upsertTags } from './library';

export const EXPORT_FORMAT = 'stub-library';
export const EXPORT_VERSION = 1;

// ───────────────────────── Export ─────────────────────────

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ts = z.string().min(10).max(40);

const identitySchema = z.object({ provider: z.string().max(20), mediaType: z.string().max(10), externalId: z.string().max(80) });

export const exportEntrySchema = z.object({
  title: z.object({
    source: z.enum(['tmdb', 'demo', 'manual']),
    kind: z.enum(['movie', 'tv']),
    identities: z.array(identitySchema).max(10),
    displayTitle: z.string().max(300),
    originalTitle: z.string().max(300).nullable().optional(),
    year: z.number().int().nullable().optional(),
    manual: z
      .object({
        originalLanguage: z.string().nullable().optional(),
        countries: z.array(z.string()).optional(),
        runtime: z.number().nullable().optional(),
        overview: z.string().nullable().optional(),
        isAnime: z.boolean().optional(),
        isAnimation: z.boolean().optional(),
        seasons: z.array(z.object({ number: z.number().int(), episodes: z.number().int() })).optional(),
      })
      .nullable()
      .optional(),
  }),
  status: z.enum(STATUSES),
  rating: z.number().nullable().refine((v) => v === null || isValidRating(v), 'Invalid rating'),
  ratedAt: ts.nullable().optional(),
  favorite: z.boolean(),
  review: z.string().max(100_000).default(''),
  reviewSpoiler: z.boolean().default(false),
  notes: z.string().max(100_000).default(''),
  notesSpoiler: z.boolean().default(false),
  startedOn: dateStr.nullable().optional(),
  completedOn: dateStr.nullable().optional(),
  currentCycle: z.number().int().min(1).default(1),
  includeSpecials: z.boolean().default(false),
  overrideIsAnime: z.boolean().nullable().optional(),
  overrideCountries: z.array(z.string().regex(/^[A-Z]{2}$/)).nullable().optional(),
  createdAt: ts.optional(),
  tags: z.array(z.string().max(60)).default([]),
  collections: z.array(z.string().max(80)).default([]),
  sessions: z
    .array(
      z.object({
        id: z.string().uuid(),
        cycle: z.number().int().min(1),
        isRewatch: z.boolean(),
        startedOn: dateStr.nullable().optional(),
        finishedOn: dateStr.nullable().optional(),
        rating: z.number().nullable().optional(),
        note: z.string().max(20000).default(''),
        noteSpoiler: z.boolean().default(false),
      }),
    )
    .default([]),
  episodeProgress: z
    .array(z.object({ season: z.number().int().min(0), episode: z.number().int().min(0), cycle: z.number().int().min(1), watchedAt: ts }))
    .default([]),
  episodeNotes: z
    .array(
      z.object({
        id: z.string().uuid(),
        season: z.number().int().nullable().optional(),
        episode: z.number().int().nullable().optional(),
        sessionId: z.string().uuid().nullable().optional(),
        body: z.string().min(1).max(20000),
        spoiler: z.boolean().default(false),
      }),
    )
    .default([]),
});

export type ExportEntry = z.infer<typeof exportEntrySchema>;

export async function exportEntries(tx: Tx, userId: string, entryIds?: string[]): Promise<ExportEntry[]> {
  const entries = await tx<{
    id: string; title_id: string; source: 'tmdb' | 'demo' | 'manual'; kind: 'movie' | 'tv'; display_title: string; original_title: string | null;
    release_year: number | null; original_language: string | null; runtime_minutes: number | null; overview: string | null; is_anime: boolean; is_animation: boolean;
    status: (typeof STATUSES)[number]; rating: number | null; rated_at: string | null; favorite: boolean; review: string; review_spoiler: boolean;
    notes: string; notes_spoiler: boolean; started_on: string | null; completed_on: string | null; current_cycle: number; include_specials: boolean;
    override_is_anime: boolean | null; override_countries: string[] | null; created_at: string;
  }[]>`
    select le.*, t.source, t.kind, t.display_title, t.original_title, t.release_year, t.original_language, t.runtime_minutes,
           t.overview, t.is_anime, t.is_animation
    from library_entries le join titles t on t.id = le.title_id
    where le.user_id = ${userId} ${entryIds ? tx`and le.id = any(${entryIds}::uuid[])` : tx``}
    order by le.created_at`;
  if (!entries.length) return [];
  const ids = entries.map((e) => e.id);
  const titleIds = entries.map((e) => e.title_id);
  const [identities, tags, cols, sessions, progress, notes, countries, seasons] = await Promise.all([
    tx<{ title_id: string; provider: string; media_type: string; external_id: string; is_primary: boolean }[]>`
      select title_id, provider, media_type, external_id, is_primary from title_identities where title_id = any(${titleIds}::uuid[])
      order by is_primary desc`,
    tx<{ entry_id: string; name: string }[]>`select et.entry_id, t.name from entry_tags et join tags t on t.id = et.tag_id where et.entry_id = any(${ids}::uuid[])`,
    tx<{ entry_id: string; name: string }[]>`select ci.entry_id, c.name from collection_items ci join collections c on c.id = ci.collection_id where ci.entry_id = any(${ids}::uuid[])`,
    tx<{ id: string; entry_id: string; cycle: number; is_rewatch: boolean; started_on: string | null; finished_on: string | null; rating: number | null; note: string; note_spoiler: boolean }[]>`
      select id, entry_id, cycle, is_rewatch, started_on, finished_on, rating, note, note_spoiler from watch_sessions where entry_id = any(${ids}::uuid[]) order by created_at`,
    tx<{ entry_id: string; season_number: number; episode_number: number; cycle: number; watched_at: string }[]>`
      select ep.entry_id, e.season_number, e.episode_number, ep.cycle, ep.watched_at from episode_progress ep join episodes e on e.id = ep.episode_id
      where ep.entry_id = any(${ids}::uuid[]) order by e.season_number, e.episode_number`,
    tx<{ id: string; entry_id: string; season_number: number | null; episode_number: number | null; ep_season: number | null; session_id: string | null; body: string; spoiler: boolean }[]>`
      select n.id, n.entry_id, n.season_number, e.episode_number, e.season_number as ep_season, n.session_id, n.body, n.spoiler
      from episode_notes n left join episodes e on e.id = n.episode_id where n.entry_id = any(${ids}::uuid[])`,
    tx<{ title_id: string; country_code: string }[]>`select title_id, country_code from title_countries where title_id = any(${titleIds}::uuid[]) and role = 'origin'`,
    tx<{ title_id: string; season_number: number; episode_count: number | null }[]>`select title_id, season_number, episode_count from seasons where title_id = any(${titleIds}::uuid[])`,
  ]);
  const group = <T extends Record<string, unknown>>(rows: T[], key: keyof T) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r[key] as string, [...(m.get(r[key] as string) ?? []), r]);
    return m;
  };
  const gIdent = group(identities, 'title_id');
  const gTags = group(tags, 'entry_id');
  const gCols = group(cols, 'entry_id');
  const gSess = group(sessions, 'entry_id');
  const gProg = group(progress, 'entry_id');
  const gNotes = group(notes, 'entry_id');
  const gCountries = group(countries, 'title_id');
  const gSeasons = group(seasons, 'title_id');

  return entries.map((e) => ({
    title: {
      source: e.source,
      kind: e.kind,
      identities: (gIdent.get(e.title_id) ?? []).map((i) => ({ provider: i.provider, mediaType: i.media_type, externalId: i.external_id })),
      displayTitle: e.display_title,
      originalTitle: e.original_title,
      year: e.release_year,
      manual: e.source === 'manual'
        ? {
            originalLanguage: e.original_language,
            countries: (gCountries.get(e.title_id) ?? []).map((c) => c.country_code),
            runtime: e.runtime_minutes,
            overview: e.overview,
            isAnime: e.is_anime,
            isAnimation: e.is_animation,
            seasons: (gSeasons.get(e.title_id) ?? []).map((s) => ({ number: s.season_number, episodes: s.episode_count ?? 0 })),
          }
        : null,
    },
    status: e.status,
    rating: e.rating,
    ratedAt: e.rated_at,
    favorite: e.favorite,
    review: e.review,
    reviewSpoiler: e.review_spoiler,
    notes: e.notes,
    notesSpoiler: e.notes_spoiler,
    startedOn: e.started_on,
    completedOn: e.completed_on,
    currentCycle: e.current_cycle,
    includeSpecials: e.include_specials,
    overrideIsAnime: e.override_is_anime,
    overrideCountries: e.override_countries,
    createdAt: e.created_at,
    tags: (gTags.get(e.id) ?? []).map((t) => t.name),
    collections: (gCols.get(e.id) ?? []).map((c) => c.name),
    sessions: (gSess.get(e.id) ?? []).map((s) => ({
      id: s.id, cycle: s.cycle, isRewatch: s.is_rewatch, startedOn: s.started_on, finishedOn: s.finished_on, rating: s.rating, note: s.note, noteSpoiler: s.note_spoiler,
    })),
    episodeProgress: (gProg.get(e.id) ?? []).map((p) => ({ season: p.season_number, episode: p.episode_number, cycle: p.cycle, watchedAt: p.watched_at })),
    episodeNotes: (gNotes.get(e.id) ?? []).map((n) => ({
      id: n.id, season: n.season_number ?? n.ep_season, episode: n.episode_number, sessionId: n.session_id, body: n.body, spoiler: n.spoiler,
    })),
  }));
}

export async function exportAll(userId: string, email: string | null) {
  return withUser(userId, async (tx) => {
    const [profile] = await tx<{ display_name: string | null; preferences: Record<string, unknown> }[]>`select display_name, preferences from profiles where id = ${userId}`;
    const collections = await tx<{ name: string; description: string }[]>`select name, description from collections where user_id = ${userId} order by created_at`;
    const tags = await tx<{ name: string }[]>`select name from tags where user_id = ${userId} order by lower(name)`;
    const savedViews = await tx<{ name: string; filters: unknown }[]>`select name, filters from saved_views where user_id = ${userId} order by created_at`;
    const favoritePeople = await tx<{ provider: string; externalId: string; name: string }[]>`
      select p.provider, p.external_id as "externalId", p.name from favorite_people fp join people p on p.id = fp.person_id where fp.user_id = ${userId}`;
    const entries = await exportEntries(tx, userId);
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      app: APP_NAME,
      exportedAt: new Date().toISOString(),
      account: { email },
      notice: 'Your personal library. Catalog metadata is limited to identifiers and titles; details are re-fetched from the provider on import.',
      profile: { displayName: profile?.display_name ?? null, preferences: profile?.preferences ?? {} },
      tags: tags.map((t) => t.name),
      collections,
      savedViews,
      favoritePeople,
      entries,
    };
  });
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = Array.isArray(v) ? v.join('; ') : String(v);
  // Neutralize spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_COLUMNS = [
  'title', 'original_title', 'year', 'type', 'tmdb_id', 'imdb_id', 'status', 'my_rating', 'favorite', 'tags', 'collections',
  'date_added', 'started_on', 'completed_on', 'last_watched', 'times_watched', 'episodes_watched', 'review', 'notes',
] as const;

export function entriesToCsv(entries: ExportEntry[], extra: Map<number, { lastWatched: string | null }> = new Map()): string {
  const lines = [CSV_COLUMNS.join(',')];
  entries.forEach((e, i) => {
    const tmdb = e.title.identities.find((x) => x.provider === 'tmdb');
    const imdb = e.title.identities.find((x) => x.provider === 'imdb');
    const finished = e.sessions.filter((s) => s.finishedOn || e.status === 'completed').length;
    const currentEps = e.episodeProgress.filter((p) => p.cycle === e.currentCycle && p.season > 0).length;
    lines.push([
      e.title.displayTitle, e.title.originalTitle, e.title.year, e.title.kind, tmdb?.externalId, imdb?.externalId, e.status, e.rating,
      e.favorite ? 'yes' : 'no', e.tags, e.collections, e.createdAt?.slice(0, 10), e.startedOn, e.completedOn,
      extra.get(i)?.lastWatched ?? e.sessions.map((s) => s.finishedOn).filter(Boolean).sort().at(-1) ?? null,
      finished, e.title.kind === 'tv' ? currentEps : '', e.review, e.notes,
    ].map(csvCell).join(','));
  });
  return lines.join('\r\n') + '\r\n';
}

// ───────────────────────── Import (JSON restore) ─────────────────────────

export const importChunkSchema = z.object({
  importId: z.string().uuid(),
  mode: z.enum(['merge', 'overwrite']).default('merge'),
  entries: z.array(z.unknown()).max(50),
  meta: z
    .object({
      tags: z.array(z.string().max(60)).max(2000).optional(),
      collections: z.array(z.object({ name: z.string().max(80), description: z.string().max(500).optional() })).max(500).optional(),
      savedViews: z.array(z.object({ name: z.string().max(60), filters: z.record(z.unknown()) })).max(200).optional(),
      favoritePeople: z.array(z.object({ provider: z.string(), externalId: z.string(), name: z.string() })).max(500).optional(),
      preferences: z.record(z.unknown()).optional(),
    })
    .optional(),
});

export interface ImportRowResult {
  index: number;
  title: string;
  outcome: 'created' | 'merged' | 'overwritten' | 'failed';
  message?: string;
  keptExistingNotes?: boolean;
  unmatchedEpisodes?: number;
}

async function resolveImportedTitle(userId: string, e: ExportEntry): Promise<string> {
  if (e.title.source === 'manual') {
    const existing = await withUser(userId, (tx) => tx<{ id: string }[]>`
      select id from titles where owner_user_id = ${userId} and source = 'manual' and kind = ${e.title.kind}
        and lower(display_title) = lower(${e.title.displayTitle}) and release_year is not distinct from ${e.title.year ?? null}`);
    if (existing[0]) return existing[0].id;
    const m = e.title.manual ?? {};
    const { titleId } = await createManualTitle(userId, {
      kind: e.title.kind,
      title: e.title.displayTitle,
      originalTitle: e.title.originalTitle ?? undefined,
      year: e.title.year ?? null,
      originalLanguage: m.originalLanguage && /^[a-z]{2,3}$/.test(m.originalLanguage) ? m.originalLanguage : null,
      countries: (m.countries ?? []).filter((c) => /^[A-Z]{2}$/.test(c)),
      runtime: m.runtime ?? null,
      overview: m.overview ?? undefined,
      isAnime: m.isAnime,
      isAnimation: m.isAnimation,
      seasons: m.seasons,
    });
    return titleId;
  }
  // Prefer the provider identity; fall back to any identity already known in this database.
  const primary = e.title.identities.find((i) => isProviderId(i.provider) && (i.mediaType === 'movie' || i.mediaType === 'tv'));
  for (const i of e.title.identities) {
    const rows = await db()<{ title_id: string }[]>`
      select title_id from title_identities where provider = ${i.provider} and media_type = ${i.mediaType} and external_id = ${i.externalId}`;
    if (rows[0]) return rows[0].title_id;
  }
  if (!primary || !isProviderId(primary.provider)) throw new HttpError(422, 'No usable catalog identity.');
  const ensured = await ensureProviderTitle(primary.provider, primary.mediaType as 'movie' | 'tv', primary.externalId);
  return ensured.titleId;
}

/**
 * Restore entries from the app's own JSON. Retry-safe: entries are keyed by title, sessions and notes
 * by their original ids, progress by (episode, cycle). In merge mode existing notes are never
 * overwritten; overwrite mode replaces entry fields with the file's values.
 */
export async function importEntries(userId: string, rawEntries: unknown[], mode: 'merge' | 'overwrite', offset = 0): Promise<ImportRowResult[]> {
  const results: ImportRowResult[] = [];
  for (let i = 0; i < rawEntries.length; i++) {
    const parsed = exportEntrySchema.safeParse(rawEntries[i]);
    const label = (rawEntries[i] as { title?: { displayTitle?: string } })?.title?.displayTitle ?? `Row ${offset + i + 1}`;
    if (!parsed.success) {
      results.push({ index: offset + i, title: label, outcome: 'failed', message: parsed.error.issues[0]?.message ?? 'Invalid entry' });
      continue;
    }
    const e = parsed.data;
    try {
      const titleId = await resolveImportedTitle(userId, e);
      if (e.title.kind === 'tv' && e.episodeProgress.length && e.title.source !== 'manual') await ensureAllSeasons(titleId);
      results.push({ index: offset + i, title: e.title.displayTitle, ...(await applyEntry(userId, titleId, e, mode)) });
    } catch (err) {
      const message = err instanceof HttpError ? err.message : (err as { userMessage?: () => string })?.userMessage?.() ?? 'Could not import this title.';
      results.push({ index: offset + i, title: e.title.displayTitle, outcome: 'failed', message });
    }
  }
  return results;
}

async function applyEntry(userId: string, titleId: string, e: ExportEntry, mode: 'merge' | 'overwrite') {
  return withUser(userId, async (tx) => {
    const existing = await tx<{ id: string; status: string; rating: number | null; notes: string; review: string; favorite: boolean; started_on: string | null; completed_on: string | null; current_cycle: number }[]>`
      select id, status, rating, notes, review, favorite, started_on, completed_on, current_cycle from library_entries where user_id = ${userId} and title_id = ${titleId}`;
    let entryId: string;
    let outcome: 'created' | 'merged' | 'overwritten';
    let keptExistingNotes = false;
    if (!existing[0]) {
      const [row] = await tx<{ id: string }[]>`
        insert into library_entries (user_id, title_id, status, rating, rated_at, favorite, review, review_spoiler, notes, notes_spoiler,
          started_on, completed_on, current_cycle, include_specials, override_is_anime, override_countries, created_at)
        values (${userId}, ${titleId}, ${e.status}, ${e.rating}, ${e.ratedAt ?? (e.rating !== null ? new Date().toISOString() : null)}, ${e.favorite},
          ${e.review}, ${e.reviewSpoiler}, ${e.notes}, ${e.notesSpoiler}, ${e.startedOn ?? null}, ${e.completedOn ?? null}, ${e.currentCycle},
          ${e.includeSpecials}, ${e.overrideIsAnime ?? null}, ${e.overrideCountries?.length ? e.overrideCountries : null}, ${e.createdAt ?? new Date().toISOString()})
        on conflict (user_id, title_id) do nothing
        returning id`;
      entryId = row?.id ?? (await tx<{ id: string }[]>`select id from library_entries where user_id = ${userId} and title_id = ${titleId}`)[0].id;
      outcome = 'created';
    } else {
      const cur = existing[0];
      entryId = cur.id;
      if (mode === 'overwrite') {
        await tx`update library_entries set status = ${e.status}, rating = ${e.rating}, rated_at = ${e.ratedAt ?? null}, favorite = ${e.favorite},
          review = ${e.review}, review_spoiler = ${e.reviewSpoiler}, review_version = review_version + 1,
          notes = ${e.notes}, notes_spoiler = ${e.notesSpoiler}, notes_version = notes_version + 1,
          started_on = ${e.startedOn ?? null}, completed_on = ${e.completedOn ?? null},
          current_cycle = greatest(current_cycle, ${e.currentCycle}), include_specials = ${e.includeSpecials},
          override_is_anime = ${e.overrideIsAnime ?? null}, override_countries = ${e.overrideCountries?.length ? e.overrideCountries : null}
          where id = ${entryId}`;
        outcome = 'overwritten';
      } else {
        // Merge: fill only what's empty. Never replace existing writing.
        keptExistingNotes = Boolean((cur.notes.trim() && e.notes.trim() && cur.notes !== e.notes) || (cur.review.trim() && e.review.trim() && cur.review !== e.review));
        await tx`update library_entries set
          rating = coalesce(rating, ${e.rating}),
          favorite = favorite or ${e.favorite},
          notes = case when btrim(notes) = '' then ${e.notes} else notes end,
          review = case when btrim(review) = '' then ${e.review} else review end,
          started_on = coalesce(started_on, ${e.startedOn ?? null}),
          completed_on = coalesce(completed_on, ${e.completedOn ?? null}),
          current_cycle = greatest(current_cycle, ${e.currentCycle}),
          status = case when status = 'plan_to_watch' then ${e.status} else status end
          where id = ${entryId}`;
        outcome = 'merged';
      }
    }

    if (e.tags.length) {
      const tagIds = await upsertTags(tx, userId, e.tags);
      if (tagIds.length) {
        await tx`insert into entry_tags (entry_id, tag_id, user_id) select ${entryId}, unnest(${tagIds}::uuid[]), ${userId} on conflict do nothing`;
      }
    }
    for (const name of e.collections) {
      const [c] = await tx<{ id: string }[]>`
        insert into collections (user_id, name) values (${userId}, ${name})
        on conflict (user_id, lower(name)) do update set name = collections.name returning id`;
      await tx`insert into collection_items (collection_id, entry_id, user_id) values (${c.id}, ${entryId}, ${userId}) on conflict do nothing`;
    }
    for (const s of e.sessions) {
      await tx`insert into watch_sessions (id, user_id, entry_id, cycle, is_rewatch, started_on, finished_on, rating, note, note_spoiler)
               values (${s.id}, ${userId}, ${entryId}, ${s.cycle}, ${s.isRewatch}, ${s.startedOn ?? null}, ${s.finishedOn ?? null},
                       ${s.rating != null && isValidRating(s.rating) ? s.rating : null}, ${s.note}, ${s.noteSpoiler})
               on conflict (id) do nothing`;
    }
    let unmatchedEpisodes = 0;
    if (e.episodeProgress.length) {
      const eps = await tx<{ id: string; season_number: number; episode_number: number }[]>`
        select id, season_number, episode_number from episodes where title_id = ${titleId}`;
      const byNum = new Map(eps.map((x) => [`${x.season_number}:${x.episode_number}`, x.id]));
      const rows = e.episodeProgress
        .map((p) => ({ id: byNum.get(`${p.season}:${p.episode}`), p }))
        .filter((r) => {
          if (!r.id) unmatchedEpisodes++;
          return r.id;
        })
        .map((r) => ({ user_id: userId, entry_id: entryId, episode_id: r.id!, cycle: r.p.cycle, watched_at: r.p.watchedAt }));
      if (rows.length) {
        await tx`insert into episode_progress ${tx(rows, 'user_id', 'entry_id', 'episode_id', 'cycle', 'watched_at')} on conflict do nothing`;
      }
    }
    for (const n of e.episodeNotes) {
      let episodeId: string | null = null;
      if (n.season != null && n.episode != null) {
        const r = await tx<{ id: string }[]>`select id from episodes where title_id = ${titleId} and season_number = ${n.season} and episode_number = ${n.episode}`;
        episodeId = r[0]?.id ?? null;
      }
      const sessionOk = n.sessionId ? (await tx`select 1 from watch_sessions where id = ${n.sessionId} and entry_id = ${entryId}`).length > 0 : false;
      await tx`insert into episode_notes (id, user_id, entry_id, season_number, episode_id, session_id, body, spoiler)
               values (${n.id}, ${userId}, ${entryId}, ${n.season ?? null}, ${episodeId}, ${sessionOk ? n.sessionId! : null}, ${n.body}, ${n.spoiler})
               on conflict (id) do nothing`;
    }
    await recomputeLastWatched(tx, entryId);
    return { outcome, keptExistingNotes, unmatchedEpisodes };
  });
}

export async function importMeta(userId: string, meta: NonNullable<z.infer<typeof importChunkSchema>['meta']>) {
  await withUser(userId, async (tx) => {
    if (meta.tags?.length) await upsertTags(tx, userId, meta.tags);
    for (const c of meta.collections ?? []) {
      await tx`insert into collections (user_id, name, description) values (${userId}, ${c.name}, ${c.description ?? ''})
               on conflict (user_id, lower(name)) do nothing`;
    }
    for (const v of meta.savedViews ?? []) {
      await tx`insert into saved_views (user_id, name, filters) values (${userId}, ${v.name}, ${tx.json(v.filters as never)})
               on conflict (user_id, lower(name)) do nothing`;
    }
    if (meta.preferences) {
      await tx`update profiles set preferences = ${tx.json(meta.preferences as never)} || preferences where id = ${userId}`;
    }
  });
  for (const p of meta.favoritePeople ?? []) {
    const rows = await db()<{ id: string }[]>`select id from people where provider = ${p.provider} and external_id = ${p.externalId}`;
    if (rows[0]) {
      await withUser(userId, (tx) => tx`insert into favorite_people (user_id, person_id) values (${userId}, ${rows[0].id}) on conflict do nothing`);
    }
  }
}

// ───────────────────────── CSV import: matching ─────────────────────────

export const csvMatchSchema = z.object({
  rows: z
    .array(
      z.object({
        index: z.number().int(),
        title: z.string().trim().max(300),
        year: z.number().int().min(1870).max(2100).nullable().optional(),
        kind: z.enum(['movie', 'tv']).nullable().optional(),
        tmdbId: z.string().regex(/^\d+$/).nullable().optional(),
      }),
    )
    .max(20),
});

export interface CsvMatch {
  index: number;
  status: 'exact' | 'uncertain' | 'unmatched' | 'in_library';
  chosen: string | null;
  candidates: { key: string; title: string; originalTitle: string | null; year: number | null; kind: 'movie' | 'tv'; posterPath: string | null; overview: string | null; countries: string[] }[];
  inLibrary: boolean;
  message?: string;
}

export async function matchCsvRows(userId: string, rows: z.infer<typeof csvMatchSchema>['rows']): Promise<CsvMatch[]> {
  const provider = primaryProvider();
  const out: CsvMatch[] = [];
  for (const row of rows) {
    try {
      if (row.tmdbId && row.kind && provider.id === 'tmdb') {
        const ensured = await ensureProviderTitle('tmdb', row.kind, row.tmdbId);
        const [t] = await db()<{ display_title: string; original_title: string | null; release_year: number | null; poster_path: string | null; overview: string | null }[]>`
          select display_title, original_title, release_year, poster_path, overview from titles where id = ${ensured.titleId}`;
        const key = titleKey('tmdb', row.kind, row.tmdbId);
        out.push({
          index: row.index, status: 'exact', chosen: key, inLibrary: await inLibrary(userId, ensured.titleId),
          candidates: [{ key, title: t.display_title, originalTitle: t.original_title, year: t.release_year, kind: row.kind, posterPath: t.poster_path, overview: t.overview, countries: [] }],
        });
        continue;
      }
      if (!row.title) {
        out.push({ index: row.index, status: 'unmatched', chosen: null, candidates: [], inLibrary: false, message: 'No title in this row.' });
        continue;
      }
      const page = await provider.search(row.title, { type: row.kind ?? 'multi', page: 1 });
      const titles = page.results.filter((r) => r.kind === 'title').slice(0, 6) as Extract<(typeof page.results)[number], { kind: 'title' }>[];
      const candidates = titles.map((r) => ({
        key: titleKey(r.provider, r.mediaType, r.externalId), title: r.title, originalTitle: r.originalTitle, year: r.year,
        kind: r.mediaType, posterPath: r.posterPath, overview: r.overview, countries: r.originCountries,
      }));
      const norm = normalizeForSearch(row.title);
      const exact = candidates.filter(
        (c) =>
          (normalizeForSearch(c.title) === norm || normalizeForSearch(c.originalTitle ?? '') === norm) &&
          (!row.year || c.year === row.year) &&
          (!row.kind || c.kind === row.kind),
      );
      // Exact only when one candidate matches title AND year (when a year is given). Same-name
      // remakes without a year stay uncertain so the user decides.
      const confident = exact.length === 1 && (row.year || candidates.filter((c) => normalizeForSearch(c.title) === norm).length === 1);
      const chosen = confident ? exact[0].key : null;
      out.push({
        index: row.index,
        status: candidates.length === 0 ? 'unmatched' : confident ? 'exact' : 'uncertain',
        chosen,
        candidates,
        inLibrary: false,
      });
    } catch (err) {
      out.push({ index: row.index, status: 'unmatched', chosen: null, candidates: [], inLibrary: false, message: (err as { userMessage?: () => string })?.userMessage?.() ?? 'Lookup failed. Try again.' });
    }
  }
  return out;
}

async function inLibrary(userId: string, titleId: string) {
  const r = await withUser(userId, (tx) => tx`select 1 from library_entries where user_id = ${userId} and title_id = ${titleId}`);
  return r.length > 0;
}

// ───────────────────────── CSV import: commit ─────────────────────────

export const csvCommitSchema = z.object({
  duplicateMode: z.enum(['skip', 'fill', 'overwrite']).default('skip'),
  rows: z
    .array(
      z.object({
        index: z.number().int(),
        key: z.string().max(120),
        status: z.enum(STATUSES).nullable().optional(),
        rating: z.number().nullable().optional(),
        favorite: z.boolean().nullable().optional(),
        tags: z.array(z.string().max(60)).max(30).optional(),
        collections: z.array(z.string().max(80)).max(20).optional(),
        review: z.string().max(100_000).optional(),
        notes: z.string().max(100_000).optional(),
        startedOn: dateStr.nullable().optional(),
        completedOn: dateStr.nullable().optional(),
        watchedOn: dateStr.nullable().optional(),
      }),
    )
    .max(25),
});

export async function commitCsvRows(userId: string, input: z.infer<typeof csvCommitSchema>) {
  const results: { index: number; outcome: 'created' | 'updated' | 'skipped_duplicate' | 'failed'; message?: string }[] = [];
  const { resolveTitleKey } = await import('./catalog');
  for (const r of input.rows) {
    try {
      const ensured = await resolveTitleKey(r.key);
      if (!ensured) throw new HttpError(404, 'Title not found.');
      const rating = r.rating != null && isValidRating(r.rating) ? r.rating : null;
      const status = r.status ?? (r.completedOn || r.watchedOn ? 'completed' : 'plan_to_watch');
      const finished = r.completedOn ?? r.watchedOn ?? null;
      const outcome = await withUser(userId, async (tx) => {
        const existing = await tx<{ id: string }[]>`select id from library_entries where user_id = ${userId} and title_id = ${ensured.titleId}`;
        let entryId: string;
        let outcome: 'created' | 'updated' | 'skipped_duplicate';
        if (existing[0]) {
          entryId = existing[0].id;
          if (input.duplicateMode === 'skip') return 'skipped_duplicate' as const;
          if (input.duplicateMode === 'fill') {
            await tx`update library_entries set rating = coalesce(rating, ${rating}), rated_at = coalesce(rated_at, ${rating !== null ? new Date().toISOString() : null}),
              favorite = favorite or ${r.favorite ?? false},
              notes = case when btrim(notes) = '' then ${r.notes ?? ''} else notes end,
              review = case when btrim(review) = '' then ${r.review ?? ''} else review end,
              started_on = coalesce(started_on, ${r.startedOn ?? null}), completed_on = coalesce(completed_on, ${r.completedOn ?? null})
              where id = ${entryId}`;
          } else {
            await tx`update library_entries set status = ${status}, rating = ${rating}, rated_at = ${rating !== null ? new Date().toISOString() : null},
              favorite = ${r.favorite ?? false}, notes = ${r.notes ?? ''}, notes_version = notes_version + 1,
              review = ${r.review ?? ''}, review_version = review_version + 1,
              started_on = ${r.startedOn ?? null}, completed_on = ${r.completedOn ?? null} where id = ${entryId}`;
          }
          outcome = 'updated';
        } else {
          const [row] = await tx<{ id: string }[]>`
            insert into library_entries (user_id, title_id, status, rating, rated_at, favorite, notes, review, started_on, completed_on)
            values (${userId}, ${ensured.titleId}, ${status}, ${rating}, ${rating !== null ? new Date().toISOString() : null}, ${r.favorite ?? false},
                    ${r.notes ?? ''}, ${r.review ?? ''}, ${r.startedOn ?? null}, ${r.completedOn ?? null})
            on conflict (user_id, title_id) do nothing returning id`;
          if (!row) return 'skipped_duplicate' as const;
          entryId = row.id;
          outcome = 'created';
          if (status === 'completed' || finished) {
            await tx`insert into watch_sessions (user_id, entry_id, cycle, finished_on, started_on) values (${userId}, ${entryId}, 1, ${finished}, ${r.startedOn ?? null})`;
          }
        }
        if (r.tags?.length) {
          const ids = await upsertTags(tx, userId, r.tags);
          if (ids.length) await tx`insert into entry_tags (entry_id, tag_id, user_id) select ${entryId}, unnest(${ids}::uuid[]), ${userId} on conflict do nothing`;
        }
        for (const name of r.collections ?? []) {
          const [c] = await tx<{ id: string }[]>`insert into collections (user_id, name) values (${userId}, ${name})
            on conflict (user_id, lower(name)) do update set name = collections.name returning id`;
          await tx`insert into collection_items (collection_id, entry_id, user_id) values (${c.id}, ${entryId}, ${userId}) on conflict do nothing`;
        }
        await recomputeLastWatched(tx, entryId);
        return outcome;
      });
      results.push({ index: r.index, outcome });
    } catch (err) {
      results.push({ index: r.index, outcome: 'failed', message: err instanceof HttpError ? err.message : (err as { userMessage?: () => string })?.userMessage?.() ?? 'Could not import this row.' });
    }
  }
  return results;
}

// ───────────────────────── Remove with undo ─────────────────────────

export async function deleteEntryWithSnapshot(userId: string, entryId: string) {
  return withUser(userId, async (tx) => {
    const [snapshot] = await exportEntries(tx, userId, [entryId]);
    if (!snapshot) throw new HttpError(404, 'That title is not in your library.');
    await tx`delete from library_entries where id = ${entryId} and user_id = ${userId}`;
    return snapshot;
  });
}

// ───────────────────────── Account deletion ─────────────────────────

export async function deleteAccountData(userId: string) {
  // Cascades remove entries, notes, sessions, progress, tags, collections, views, and manual titles.
  await db().begin(async (tx) => {
    await tx`delete from library_entries where user_id = ${userId}`;
    await tx`delete from titles where owner_user_id = ${userId}`;
    await tx`delete from profiles where id = ${userId}`;
    await tx`delete from auth.users where id = ${userId}`;
  });
}
