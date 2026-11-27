import { beforeAll, describe, expect, it } from 'vitest';
import { withUser } from '@/server/db';
import { saveText, setEntryCollections, setEntryTags, updateEntry, listLibrary } from '@/server/library';
import { markEpisodes, upsertSession, upsertEpisodeNote } from '@/server/progress';
import { createCollection, createManualTitle } from '@/server/personal';
import { saveEntry } from '@/server/library';
import { deleteEntryWithSnapshot, entriesToCsv, exportAll, importEntries, commitCsvRows, matchCsvRows } from '@/server/portability';
import { parseFilters } from '@/lib/filters';
import { db } from '@/server/db';
import { createUser, save, TODAY } from './helpers';

let u: string;

function stripVolatile(x: unknown) {
  return JSON.parse(JSON.stringify(x, (k, v) => (['exportedAt', 'account', 'ratedAt', 'createdAt'].includes(k) ? undefined : v)));
}

describe('export and import', () => {
  beforeAll(async () => {
    u = await createUser('export@example.com');
    const cloy = await save(u, 'tv', 'kr-cloy', 'watching');
    await updateEntry(u, cloy.entryId, { rating: 8.5, favorite: true, startedOn: '2026-01-02' });
    await saveText(u, cloy.entryId, { field: 'notes', body: 'Line one\nLine "two", with commas', baseVersion: 0 });
    await saveText(u, cloy.entryId, { field: 'review', body: '=HYPERLINK("x") sweet', baseVersion: 0 });
    await setEntryTags(u, cloy.entryId, ['comfort', 'kdrama']);
    const { id } = await createCollection(u, { name: 'Comfort shows' });
    await setEntryCollections(u, cloy.entryId, [id]);
    const eps = await db()<{ id: string }[]>`select e.id from episodes e join library_entries le on le.title_id = e.title_id where le.id = ${cloy.entryId} and e.season_number = 1 order by e.episode_number limit 3`;
    await markEpisodes(u, cloy.entryId, { episodeIds: eps.map((e) => e.id), watched: true, today: TODAY });
    await upsertEpisodeNote(u, cloy.entryId, { id: crypto.randomUUID(), episodeId: eps[1].id, body: 'The village women!', spoiler: true });
    const movie = await save(u, 'movie', 'in-drishyam-hi', 'completed');
    await upsertSession(u, movie.entryId, { id: crypto.randomUUID(), finishedOn: '2026-02-10', note: 'With family' });
    const manual = await createManualTitle(u, { kind: 'tv', title: 'Obscure web series', year: 2021, seasons: [{ number: 1, episodes: 6 }], countries: ['TH'] });
    await saveEntry(u, manual.titleId, { status: 'completed' });
  });

  it('JSON export → wipe → import restores every personal record', async () => {
    const before = await exportAll(u, 'export@example.com');
    expect(before.entries).toHaveLength(3);
    // Wipe the library.
    await withUser(u, (tx) => tx`delete from library_entries where user_id = ${u}`);
    await withUser(u, (tx) => tx`delete from collections where user_id = ${u}`);
    await withUser(u, (tx) => tx`delete from tags where user_id = ${u}`);
    expect((await listLibrary(u, parseFilters({}), TODAY)).total).toBe(0);

    const results = await importEntries(u, before.entries, 'merge');
    expect(results.every((r) => r.outcome === 'created')).toBe(true);
    const after = await exportAll(u, 'export@example.com');
    const norm = (e: typeof before) => stripVolatile(e.entries).sort((a: { title: { displayTitle: string } }, b: { title: { displayTitle: string } }) => a.title.displayTitle.localeCompare(b.title.displayTitle));
    expect(norm(after)).toEqual(norm(before));
  });

  it('importing the same file twice creates no duplicates', async () => {
    const data = await exportAll(u, null);
    const again = await importEntries(u, data.entries, 'merge');
    expect(again.every((r) => r.outcome === 'merged')).toBe(true);
    const after = await exportAll(u, null);
    expect(after.entries).toHaveLength(3);
    const cloy = after.entries.find((e) => e.title.displayTitle === 'Crash Landing on You')!;
    expect(cloy.sessions.length).toBe(data.entries.find((e) => e.title.displayTitle === 'Crash Landing on You')!.sessions.length);
    expect(cloy.episodeProgress).toHaveLength(3);
  });

  it('merge never overwrites existing notes; overwrite is a deliberate choice', async () => {
    const data = await exportAll(u, null);
    const cloy = data.entries.find((e) => e.title.displayTitle === 'Crash Landing on You')!;
    const edited = { ...cloy, notes: 'from an old backup' };
    const [merged] = await importEntries(u, [edited], 'merge');
    expect(merged.keptExistingNotes).toBe(true);
    let now = (await exportAll(u, null)).entries.find((e) => e.title.displayTitle === 'Crash Landing on You')!;
    expect(now.notes).toContain('Line one');
    await importEntries(u, [edited], 'overwrite');
    now = (await exportAll(u, null)).entries.find((e) => e.title.displayTitle === 'Crash Landing on You')!;
    expect(now.notes).toBe('from an old backup');
  });

  it('CSV export quotes text safely and neutralizes spreadsheet formulas', async () => {
    const data = await exportAll(u, null);
    const csv = entriesToCsv(data.entries);
    expect(csv.split('\r\n')[0]).toContain('title,original_title,year');
    expect(csv).toContain(`"'=HYPERLINK(""x"") sweet"`);
    expect(csv).toContain('comfort; kdrama');
  });

  it('removing an entry returns a snapshot that restores notes and history', async () => {
    const data = await exportAll(u, null);
    const movie = (await listLibrary(u, parseFilters({ q: 'Drishyam' }), TODAY)).items[0];
    const snapshot = await deleteEntryWithSnapshot(u, movie.entryId);
    expect((await listLibrary(u, parseFilters({ q: 'Drishyam' }), TODAY)).total).toBe(0);
    await importEntries(u, [snapshot], 'merge');
    const restored = (await exportAll(u, null)).entries.find((e) => e.title.displayTitle === 'Drishyam')!;
    expect(stripVolatile(restored)).toEqual(stripVolatile(data.entries.find((e) => e.title.displayTitle === 'Drishyam')));
  });

  it('CSV matching separates exact, uncertain (same-name remakes) and unmatched rows', async () => {
    const m = await matchCsvRows(u, [
      { index: 0, title: 'Parasite', year: 2019 },
      { index: 1, title: 'Oldboy' },
      { index: 2, title: 'Definitely Not A Real Film Title' },
      { index: 3, title: 'Oldboy', year: 2003 },
    ]);
    expect(m[0].status).toBe('exact');
    expect(m[1].status).toBe('uncertain');
    expect(m[1].candidates.length).toBeGreaterThanOrEqual(2);
    expect(m[2].status).toBe('unmatched');
    expect(m[3]).toMatchObject({ status: 'exact', chosen: 'demo-movie-kr-oldboy' });
  });

  it('CSV commit is retry-safe and reports duplicates', async () => {
    const rows = [{ index: 0, key: 'demo-movie-kr-parasite', status: 'completed' as const, rating: 9, notes: 'imported note', watchedOn: '2020-02-09' }];
    const first = await commitCsvRows(u, { duplicateMode: 'skip', rows });
    expect(first[0].outcome).toBe('created');
    const second = await commitCsvRows(u, { duplicateMode: 'skip', rows });
    expect(second[0].outcome).toBe('skipped_duplicate');
    const sessions = await withUser(u, (tx) => tx<{ finished_on: string }[]>`
      select ws.finished_on from watch_sessions ws join library_entries le on le.id = ws.entry_id
      join title_identities ti on ti.title_id = le.title_id where ti.external_id = 'kr-parasite' and le.user_id = ${u}`);
    expect(sessions).toEqual([{ finished_on: '2020-02-09' }]);
  });
});
