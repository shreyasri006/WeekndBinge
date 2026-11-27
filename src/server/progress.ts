import 'server-only';
import { z } from 'zod';
import { isValidRating } from '@/lib/rating';
import { withUser, type Tx } from './db';
import { HttpError } from './auth';
import { getEntry, recomputeLastWatched } from './library';

export interface EpisodeView {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  name: string | null;
  overview: string | null;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
  aired: boolean;
  watched: boolean;
  watchedAt: string | null;
  previousCycles: number; // times watched in earlier cycles
}

export interface ProgressSummary {
  cycle: number;
  watched: number;
  aired: number;
  total: number;
  unaired: number;
  specialsTotal: number;
  specialsWatched: number;
  includeSpecials: boolean;
  next: { id: string; seasonNumber: number; episodeNumber: number; name: string | null; airDate: string | null } | null;
  nextUpcoming: { seasonNumber: number; episodeNumber: number; airDate: string | null } | null;
  allAiredWatched: boolean;
  missingSeasons: boolean;
}

export function isAired(airDate: string | null, today: string): boolean {
  return Boolean(airDate && airDate <= today);
}

/** Validate a client-supplied local date; fall back to server UTC when it's implausible. */
export function normalizeToday(input: string | null | undefined): string {
  const server = new Date();
  const utc = server.toISOString().slice(0, 10);
  if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return utc;
  const diffDays = Math.abs(new Date(`${input}T00:00:00Z`).getTime() - new Date(`${utc}T00:00:00Z`).getTime()) / 86_400_000;
  return diffDays <= 1 ? input : utc;
}

export async function progressSummary(tx: Tx, entryId: string, titleId: string, cycle: number, includeSpecials: boolean, today: string): Promise<ProgressSummary> {
  const [row] = await tx<{
    watched: number; aired: number; total_known: number; unaired: number; specials_total: number; specials_watched: number;
    season_total: number | null; number_of_episodes: number | null;
  }[]>`
    select
      count(*) filter (where ep.episode_id is not null and (e.season_number > 0 or ${includeSpecials}))::int as watched,
      count(*) filter (where e.air_date is not null and e.air_date <= ${today} and (e.season_number > 0 or ${includeSpecials}))::int as aired,
      count(*) filter (where e.season_number > 0 or ${includeSpecials})::int as total_known,
      count(*) filter (where (e.air_date is null or e.air_date > ${today}) and (e.season_number > 0 or ${includeSpecials}))::int as unaired,
      count(*) filter (where e.season_number = 0)::int as specials_total,
      count(*) filter (where e.season_number = 0 and ep.episode_id is not null)::int as specials_watched,
      (select sum(episode_count)::int from seasons s where s.title_id = ${titleId} and (s.season_number > 0 or ${includeSpecials})) as season_total,
      (select number_of_episodes from titles where id = ${titleId}) as number_of_episodes
    from episodes e
    left join episode_progress ep on ep.episode_id = e.id and ep.entry_id = ${entryId} and ep.cycle = ${cycle}
    where e.title_id = ${titleId}`;
  const next = await tx<{ id: string; seasonNumber: number; episodeNumber: number; name: string | null; airDate: string | null }[]>`
    select e.id, e.season_number as "seasonNumber", e.episode_number as "episodeNumber", e.name, e.air_date as "airDate"
    from episodes e
    where e.title_id = ${titleId} and (e.season_number > 0 or ${includeSpecials})
      and e.air_date is not null and e.air_date <= ${today}
      and not exists (select 1 from episode_progress ep where ep.episode_id = e.id and ep.entry_id = ${entryId} and ep.cycle = ${cycle})
    order by case when e.season_number = 0 then 1 else 0 end, e.season_number, e.episode_number
    limit 1`;
  const upcoming = await tx<{ seasonNumber: number; episodeNumber: number; airDate: string | null }[]>`
    select e.season_number as "seasonNumber", e.episode_number as "episodeNumber", e.air_date as "airDate"
    from episodes e
    where e.title_id = ${titleId} and e.season_number > 0 and (e.air_date is null or e.air_date > ${today})
    order by e.air_date nulls last, e.season_number, e.episode_number limit 1`;
  const total = Math.max(row.total_known, row.season_total ?? 0);
  return {
    cycle,
    watched: row.watched,
    aired: row.aired,
    total,
    unaired: row.unaired,
    specialsTotal: row.specials_total,
    specialsWatched: row.specials_watched,
    includeSpecials,
    next: next[0] ?? null,
    nextUpcoming: upcoming[0] ?? null,
    allAiredWatched: row.aired > 0 && row.watched >= row.aired,
    missingSeasons: (row.season_total ?? 0) > row.total_known,
  };
}

export async function seasonEpisodes(userId: string, titleId: string, seasonNumber: number, today: string) {
  return withUser(userId, async (tx) => {
    const entry = await tx<{ id: string; current_cycle: number }[]>`
      select id, current_cycle from library_entries where user_id = ${userId} and title_id = ${titleId}`;
    const entryId = entry[0]?.id ?? null;
    const cycle = entry[0]?.current_cycle ?? 1;
    const rows = await tx<Omit<EpisodeView, 'aired'>[]>`
      select e.id, e.season_number as "seasonNumber", e.episode_number as "episodeNumber", e.name, e.overview,
             e.air_date as "airDate", e.runtime_minutes as runtime, e.still_path as "stillPath",
             (cur.episode_id is not null) as watched, cur.watched_at as "watchedAt",
             (select count(*)::int from episode_progress p where p.episode_id = e.id and p.entry_id = ${entryId} and p.cycle < ${cycle}) as "previousCycles"
      from episodes e
      left join episode_progress cur on cur.episode_id = e.id and cur.entry_id = ${entryId} and cur.cycle = ${cycle}
      where e.title_id = ${titleId} and e.season_number = ${seasonNumber}
      order by e.episode_number`;
    return { entryId, cycle, episodes: rows.map((r) => ({ ...r, aired: isAired(r.airDate, today) })) as EpisodeView[] };
  });
}

export const markSchema = z.object({
  episodeIds: z.array(z.string().uuid()).min(1).max(2000),
  watched: z.boolean(),
  allowUnaired: z.boolean().optional(),
  today: z.string().optional(),
  watchedAt: z.string().datetime().optional(),
});

/**
 * Mark or unmark episodes for the entry's current viewing cycle.
 * Unaired episodes (future or unknown air date) are skipped unless the user explicitly confirms.
 * Returns exactly which rows changed so undo can reverse only those.
 */
export async function markEpisodes(userId: string, entryId: string, input: z.infer<typeof markSchema>) {
  const today = normalizeToday(input.today);
  return withUser(userId, async (tx) => {
    const entry = await getEntry(tx, userId, entryId);
    const eps = await tx<{ id: string; air_date: string | null }[]>`
      select id, air_date from episodes where title_id = ${entry.titleId} and id = any(${input.episodeIds}::uuid[])`;
    if (eps.length !== new Set(input.episodeIds).size) throw new HttpError(400, 'Some episodes do not belong to this title.');

    let changed: string[] = [];
    let skippedUnaired: string[] = [];
    let autoStatus: string | null = null;
    if (input.watched) {
      const allowed = eps.filter((e) => input.allowUnaired || isAired(e.air_date, today));
      skippedUnaired = eps.filter((e) => !allowed.includes(e)).map((e) => e.id);
      if (allowed.length) {
        const at = input.watchedAt ?? new Date().toISOString();
        const inserted = await tx<{ episode_id: string }[]>`
          insert into episode_progress (user_id, entry_id, episode_id, cycle, watched_at)
          select ${userId}, ${entryId}, unnest(${allowed.map((e) => e.id)}::uuid[]), ${entry.currentCycle}, ${at}
          on conflict (entry_id, episode_id, cycle) do nothing
          returning episode_id`;
        changed = inserted.map((r) => r.episode_id);
      }
      if (changed.length && (entry.status === 'plan_to_watch' || entry.status === 'on_hold')) {
        await tx`update library_entries set status = 'watching' where id = ${entryId}`;
        autoStatus = 'watching';
      }
    } else {
      const deleted = await tx<{ episode_id: string }[]>`
        delete from episode_progress where entry_id = ${entryId} and cycle = ${entry.currentCycle}
          and episode_id = any(${input.episodeIds}::uuid[])
        returning episode_id`;
      changed = deleted.map((r) => r.episode_id);
    }
    if (changed.length) await recomputeLastWatched(tx, entryId);
    const summary = await progressSummary(tx, entryId, entry.titleId, entry.currentCycle, entry.includeSpecials, today);
    return {
      changed,
      skippedUnaired,
      autoStatus,
      summary,
      suggestCompleted: summary.allAiredWatched && entry.status !== 'completed' && input.watched,
    };
  });
}

// ───────────────────────── Watch sessions (diary) ─────────────────────────

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const sessionSchema = z.object({
  id: z.string().uuid(),
  startedOn: dateStr.nullable().optional(),
  finishedOn: dateStr.nullable().optional(),
  rating: z.number().nullable().optional().refine((v) => v == null || isValidRating(v), 'Invalid rating'),
  note: z.string().max(20000).optional(),
  noteSpoiler: z.boolean().optional(),
  isRewatch: z.boolean().optional(),
});

export interface SessionRow {
  id: string;
  cycle: number;
  isRewatch: boolean;
  startedOn: string | null;
  finishedOn: string | null;
  rating: number | null;
  note: string;
  noteSpoiler: boolean;
  createdAt: string;
  episodesWatched: number;
}

export async function listSessions(tx: Tx, entryId: string): Promise<SessionRow[]> {
  return tx<SessionRow[]>`
    select ws.id, ws.cycle, ws.is_rewatch as "isRewatch", ws.started_on as "startedOn", ws.finished_on as "finishedOn",
           ws.rating, ws.note, ws.note_spoiler as "noteSpoiler", ws.created_at as "createdAt",
           (select count(*)::int from episode_progress ep where ep.entry_id = ws.entry_id and ep.cycle = ws.cycle) as "episodesWatched"
    from watch_sessions ws where ws.entry_id = ${entryId}
    order by ws.finished_on desc nulls last, ws.created_at desc`;
}

/** Create or update a diary entry. Client-generated ids make retries safe. */
export async function upsertSession(userId: string, entryId: string, input: z.infer<typeof sessionSchema>) {
  return withUser(userId, async (tx) => {
    const entry = await getEntry(tx, userId, entryId);
    if (input.startedOn && input.finishedOn && input.startedOn > input.finishedOn) {
      throw new HttpError(400, 'Start date is after the finish date.');
    }
    const existing = await tx<{ id: string; entry_id: string }[]>`select id, entry_id from watch_sessions where id = ${input.id}`;
    if (existing[0] && existing[0].entry_id !== entryId) throw new HttpError(409, 'That diary id belongs to another title.');
    if (existing[0]) {
      const set: Record<string, unknown> = {};
      if (input.startedOn !== undefined) set.started_on = input.startedOn;
      if (input.finishedOn !== undefined) set.finished_on = input.finishedOn;
      if (input.rating !== undefined) set.rating = input.rating;
      if (input.note !== undefined) set.note = input.note;
      if (input.noteSpoiler !== undefined) set.note_spoiler = input.noteSpoiler;
      if (Object.keys(set).length) await tx`update watch_sessions set ${tx(set)} where id = ${input.id} and user_id = ${userId}`;
    } else {
      await tx`insert into watch_sessions (id, user_id, entry_id, cycle, is_rewatch, started_on, finished_on, rating, note, note_spoiler)
               values (${input.id}, ${userId}, ${entryId}, ${entry.currentCycle}, ${input.isRewatch ?? entry.currentCycle > 1},
                       ${input.startedOn ?? null}, ${input.finishedOn ?? null}, ${input.rating ?? null}, ${input.note ?? ''}, ${input.noteSpoiler ?? false})
               on conflict (id) do nothing`;
    }
    await recomputeLastWatched(tx, entryId);
    return listSessions(tx, entryId);
  });
}

export async function deleteSession(userId: string, entryId: string, sessionId: string) {
  return withUser(userId, async (tx) => {
    await getEntry(tx, userId, entryId);
    await tx`delete from watch_sessions where id = ${sessionId} and entry_id = ${entryId} and user_id = ${userId}`;
    await recomputeLastWatched(tx, entryId);
    return listSessions(tx, entryId);
  });
}

/**
 * Start a rewatch. The previous cycle's diary entry and episode history are preserved; current
 * progress starts fresh in a new cycle, and a new diary entry marks the rewatch.
 */
export async function startRewatch(userId: string, entryId: string, input: { sessionId: string; startedOn?: string | null }) {
  return withUser(userId, async (tx) => {
    const entry = await getEntry(tx, userId, entryId);
    const already = await tx`select 1 from watch_sessions where id = ${input.sessionId}`;
    if (already.length) return { entry, sessions: await listSessions(tx, entryId) }; // retried request
    const prev = await tx`select 1 from watch_sessions where entry_id = ${entryId} and cycle = ${entry.currentCycle}`;
    if (!prev.length) {
      // Record the earlier viewing without inventing its date.
      await tx`insert into watch_sessions (user_id, entry_id, cycle, is_rewatch) values (${userId}, ${entryId}, ${entry.currentCycle}, ${entry.currentCycle > 1})`;
    }
    const nextCycle = entry.currentCycle + 1;
    await tx`update library_entries set current_cycle = ${nextCycle}, status = 'watching' where id = ${entryId}`;
    await tx`insert into watch_sessions (id, user_id, entry_id, cycle, is_rewatch, started_on)
             values (${input.sessionId}, ${userId}, ${entryId}, ${nextCycle}, true, ${input.startedOn ?? null})`;
    return { entry: await getEntry(tx, userId, entryId), sessions: await listSessions(tx, entryId) };
  });
}

// ───────────────────────── Episode & season notes ─────────────────────────

export const episodeNoteSchema = z.object({
  id: z.string().uuid(),
  seasonNumber: z.number().int().min(0).nullable().optional(),
  episodeId: z.string().uuid().nullable().optional(),
  sessionId: z.string().uuid().nullable().optional(),
  body: z.string().trim().min(1).max(20000),
  spoiler: z.boolean().optional(),
});

export async function upsertEpisodeNote(userId: string, entryId: string, input: z.infer<typeof episodeNoteSchema>) {
  return withUser(userId, async (tx) => {
    const entry = await getEntry(tx, userId, entryId);
    if (input.episodeId) {
      const ok = await tx`select 1 from episodes where id = ${input.episodeId} and title_id = ${entry.titleId}`;
      if (!ok.length) throw new HttpError(400, 'That episode is not part of this title.');
    }
    if (input.sessionId) {
      const ok = await tx`select 1 from watch_sessions where id = ${input.sessionId} and entry_id = ${entryId}`;
      if (!ok.length) throw new HttpError(400, 'That diary entry is not part of this title.');
    }
    await tx`
      insert into episode_notes (id, user_id, entry_id, season_number, episode_id, session_id, body, spoiler)
      values (${input.id}, ${userId}, ${entryId}, ${input.seasonNumber ?? null}, ${input.episodeId ?? null}, ${input.sessionId ?? null}, ${input.body}, ${input.spoiler ?? false})
      on conflict (id) do update set body = excluded.body, spoiler = excluded.spoiler
      where episode_notes.user_id = ${userId}`;
    return listEpisodeNotes(tx, entryId);
  });
}

export async function deleteEpisodeNote(userId: string, entryId: string, noteId: string) {
  return withUser(userId, async (tx) => {
    await tx`delete from episode_notes where id = ${noteId} and entry_id = ${entryId} and user_id = ${userId}`;
    return listEpisodeNotes(tx, entryId);
  });
}

export async function listEpisodeNotes(tx: Tx, entryId: string) {
  return tx<{ id: string; seasonNumber: number | null; episodeId: string | null; episodeNumber: number | null; sessionId: string | null; body: string; spoiler: boolean; createdAt: string; updatedAt: string }[]>`
    select n.id, coalesce(n.season_number, e.season_number) as "seasonNumber", n.episode_id as "episodeId",
           e.episode_number as "episodeNumber", n.session_id as "sessionId", n.body, n.spoiler,
           n.created_at as "createdAt", n.updated_at as "updatedAt"
    from episode_notes n left join episodes e on e.id = n.episode_id
    where n.entry_id = ${entryId}
    order by coalesce(n.season_number, e.season_number) nulls first, e.episode_number nulls first, n.created_at`;
}
