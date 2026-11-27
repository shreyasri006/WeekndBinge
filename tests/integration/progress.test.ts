import { beforeAll, describe, expect, it } from 'vitest';
import { db, withUser } from '@/server/db';
import { markEpisodes, progressSummary, seasonEpisodes, startRewatch, upsertSession } from '@/server/progress';
import { updateEntry, getEntry } from '@/server/library';
import { getStats } from '@/server/insights';
import { createUser, save, TODAY } from './helpers';

let u: string;

async function episodeIds(titleId: string, season: number) {
  const rows = await db()<{ id: string; episode_number: number; air_date: string | null }[]>`
    select id, episode_number, air_date from episodes where title_id = ${titleId} and season_number = ${season} order by episode_number`;
  return rows;
}

describe('series progress', () => {
  let cloy: { titleId: string; entryId: string };
  beforeAll(async () => {
    u = await createUser('progress@example.com');
    cloy = await save(u, 'tv', 'kr-cloy');
  });

  it('one-tap completion, next episode, and auto Watching status', async () => {
    const eps = await episodeIds(cloy.titleId, 1);
    const r = await markEpisodes(u, cloy.entryId, { episodeIds: [eps[0].id], watched: true, today: TODAY });
    expect(r.changed).toEqual([eps[0].id]);
    expect(r.autoStatus).toBe('watching');
    expect(r.summary.next).toMatchObject({ seasonNumber: 1, episodeNumber: 2 });
    expect(r.summary.watched).toBe(1);
    // Marking it again is a no-op (retry-safe).
    const again = await markEpisodes(u, cloy.entryId, { episodeIds: [eps[0].id], watched: true, today: TODAY });
    expect(again.changed).toEqual([]);
  });

  it('specials are separate and excluded from progress by default', async () => {
    const entry = await withUser(u, (tx) => getEntry(tx, u, cloy.entryId));
    const s = await withUser(u, (tx) => progressSummary(tx, cloy.entryId, cloy.titleId, 1, entry.includeSpecials, TODAY));
    expect(s.total).toBe(16);
    expect(s.specialsTotal).toBe(3);
    const specials = await episodeIds(cloy.titleId, 0);
    await markEpisodes(u, cloy.entryId, { episodeIds: [specials[0].id], watched: true, today: TODAY });
    const after = await withUser(u, (tx) => progressSummary(tx, cloy.entryId, cloy.titleId, 1, false, TODAY));
    expect(after.watched).toBe(1);
    expect(after.specialsWatched).toBe(1);
    await updateEntry(u, cloy.entryId, { includeSpecials: true });
    const incl = await withUser(u, (tx) => progressSummary(tx, cloy.entryId, cloy.titleId, 1, true, TODAY));
    expect(incl.watched).toBe(2);
    await updateEntry(u, cloy.entryId, { includeSpecials: false });
  });

  it('bulk marking returns exactly what changed so undo reverses only that', async () => {
    const eps = await episodeIds(cloy.titleId, 1);
    const bulk = await markEpisodes(u, cloy.entryId, { episodeIds: eps.slice(0, 8).map((e) => e.id), watched: true, today: TODAY });
    expect(bulk.changed).toHaveLength(7); // episode 1 was already watched
    const undo = await markEpisodes(u, cloy.entryId, { episodeIds: bulk.changed, watched: false, today: TODAY });
    expect(undo.changed).toHaveLength(7);
    expect(undo.summary.watched).toBe(1); // episode 1 is still watched
  });

  it('future episodes are never marked watched by accident', async () => {
    const bear = await save(u, 'tv', 'us-thebear');
    const s5 = await episodeIds(bear.titleId, 5);
    const future = s5.filter((e) => e.air_date && e.air_date > TODAY);
    expect(future.length).toBeGreaterThan(0);
    const r = await markEpisodes(u, bear.entryId, { episodeIds: s5.map((e) => e.id), watched: true, today: TODAY });
    expect(r.skippedUnaired.sort()).toEqual(future.map((e) => e.id).sort());
    expect(r.changed).toHaveLength(s5.length - future.length);
    expect(r.summary.unaired).toBe(future.length);
    // Only with explicit confirmation.
    const forced = await markEpisodes(u, bear.entryId, { episodeIds: [future[0].id], watched: true, allowUnaired: true, today: TODAY });
    expect(forced.changed).toEqual([future[0].id]);
  });

  it('a rewatch keeps the first viewing’s history and starts fresh progress', async () => {
    const eps = await episodeIds(cloy.titleId, 1);
    await markEpisodes(u, cloy.entryId, { episodeIds: eps.map((e) => e.id), watched: true, today: TODAY });
    await updateEntry(u, cloy.entryId, { status: 'completed', completedOn: '2026-03-01' });
    const sessionId = crypto.randomUUID();
    const r = await startRewatch(u, cloy.entryId, { sessionId, startedOn: TODAY });
    expect(r.entry.currentCycle).toBe(2);
    expect(r.entry.status).toBe('watching');
    expect(r.sessions).toHaveLength(2);
    expect(r.sessions.find((s) => s.cycle === 1)).toMatchObject({ finishedOn: '2026-03-01', episodesWatched: 17, isRewatch: false });
    // (16 regular episodes + the special watched earlier.)
    // Retrying the same request does nothing extra.
    const retry = await startRewatch(u, cloy.entryId, { sessionId, startedOn: TODAY });
    expect(retry.sessions).toHaveLength(2);
    const view = await seasonEpisodes(u, cloy.titleId, 1, TODAY);
    expect(view.cycle).toBe(2);
    expect(view.episodes.every((e) => !e.watched)).toBe(true);
    expect(view.episodes.every((e) => e.previousCycles === 1)).toBe(true);
    await markEpisodes(u, cloy.entryId, { episodeIds: [eps[0].id], watched: true, today: TODAY });
    const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from episode_progress where entry_id = ${cloy.entryId} and cycle = 1`;
    expect(n).toBe(17); // first viewing untouched by the rewatch
  });

  it('diary entries are idempotent by id and dates stay optional', async () => {
    const movie = await save(u, 'movie', 'jp-yourname');
    const id = crypto.randomUUID();
    await upsertSession(u, movie.entryId, { id, finishedOn: '2025-12-24', rating: 9, note: 'Christmas eve' });
    const again = await upsertSession(u, movie.entryId, { id, finishedOn: '2025-12-24', rating: 9, note: 'Christmas eve' });
    expect(again).toHaveLength(1);
    await expect(upsertSession(u, movie.entryId, { id: crypto.randomUUID(), startedOn: '2025-12-25', finishedOn: '2025-12-24' })).rejects.toMatchObject({ status: 400 });
  });

  it('statistics do not count partial series as complete or double-count rewatches', async () => {
    const stats = await getStats(u, { today: TODAY });
    // The Bear has watched episodes but isn't completed: in progress, not finished.
    expect(stats.totals.series_in_progress).toBeGreaterThanOrEqual(1);
    expect(stats.totals.series_completed).toBe(0); // CLOY is now Watching (rewatch in progress)
    const korea = stats.byCountry.find((c) => c.code === 'KR');
    expect(korea?.count).toBe(1); // CLOY counted once despite two cycles
    expect(stats.time.episode_minutes).toBeGreaterThan(0);
  });
});
