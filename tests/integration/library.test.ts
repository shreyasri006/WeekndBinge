import { beforeAll, describe, expect, it } from 'vitest';
import { db, withUser } from '@/server/db';
import { bulkUpdate, listLibrary, saveEntry, saveText, setEntryCollections, setEntryTags, updateEntry } from '@/server/library';
import { createCollection } from '@/server/personal';
import { parseFilters } from '@/lib/filters';
import { createUser, demoTitle, save, TODAY } from './helpers';

let u: string;
const ids: Record<string, string> = {};

describe('saving, ratings, notes', () => {
  beforeAll(async () => {
    u = await createUser('library@example.com');
  });

  it('saving twice creates one library entry and keeps existing data', async () => {
    const titleId = await demoTitle('tv', 'kr-cloy');
    const first = await saveEntry(u, titleId, { status: 'watching' });
    await updateEntry(u, first.entry.id, { rating: 8.5 });
    const second = await saveEntry(u, titleId);
    expect(second.created).toBe(false);
    expect(second.entry.id).toBe(first.entry.id);
    expect(second.entry.rating).toBe(8.5);
    expect(second.entry.status).toBe('watching');
    const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from library_entries where user_id = ${u} and title_id = ${titleId}`;
    expect(n).toBe(1);
    ids.cloy = first.entry.id;
  });

  it('saving needs no rating, notes, or completed status; missing rating stays null', async () => {
    const { entryId } = await save(u, 'movie', 'in-3idiots');
    const rows = await withUser(u, (tx) => tx<{ rating: number | null; status: string }[]>`select rating, status from library_entries where id = ${entryId}`);
    expect(rows[0]).toEqual({ rating: null, status: 'plan_to_watch' });
  });

  it('ratings validate, change, and can be removed', async () => {
    await expect(updateEntry(u, ids.cloy, { rating: 0 as number })).rejects.toBeTruthy();
    await expect(withUser(u, (tx) => tx`update library_entries set rating = 7.3 where id = ${ids.cloy}`)).rejects.toMatchObject({ code: '23514' });
    expect((await updateEntry(u, ids.cloy, { rating: 9.5 })).rating).toBe(9.5);
    expect((await updateEntry(u, ids.cloy, { rating: null })).rating).toBeNull();
    await updateEntry(u, ids.cloy, { rating: 8.5 });
  });

  it('marking completed without a date never invents one', async () => {
    const { entryId } = await save(u, 'movie', 'kr-oldboy');
    await updateEntry(u, entryId, { status: 'completed' });
    const s = await withUser(u, (tx) => tx<{ finished_on: string | null }[]>`select finished_on from watch_sessions where entry_id = ${entryId}`);
    expect(s).toHaveLength(1);
    expect(s[0].finished_on).toBeNull();
    const e = await withUser(u, (tx) => tx<{ completed_on: string | null; last_watched_at: string | null }[]>`select completed_on, last_watched_at from library_entries where id = ${entryId}`);
    expect(e[0]).toEqual({ completed_on: null, last_watched_at: null });
  });

  it('note saves are versioned and conflicting edits are detected, not overwritten', async () => {
    const v1 = await saveText(u, ids.cloy, { field: 'notes', body: 'Captain Ri and the piano', baseVersion: 0 });
    expect(v1.version).toBe(1);
    // Laptop saves version 2…
    await saveText(u, ids.cloy, { field: 'notes', body: 'Captain Ri and the piano. Rewatch the finale.', baseVersion: 1 });
    // …while the phone still thinks it's on version 1.
    await expect(saveText(u, ids.cloy, { field: 'notes', body: 'phone edit', baseVersion: 1 })).rejects.toMatchObject({
      status: 409,
      details: { body: 'Captain Ri and the piano. Rewatch the finale.', version: 2 },
    });
    // Choosing "keep mine" forces it deliberately.
    expect((await saveText(u, ids.cloy, { field: 'notes', body: 'Captain Ri and the piano. Rewatch the finale. (phone)', baseVersion: 2 })).version).toBe(3);
  });
});

describe('combined library filters and classification', () => {
  beforeAll(async () => {
    ids.pachinko = (await save(u, 'tv', 'us-pachinko', 'watching')).entryId;
    ids.parasite = (await save(u, 'movie', 'kr-parasite', 'completed')).entryId;
    ids.reply = (await save(u, 'tv', 'kr-reply1988', 'completed')).entryId;
    ids.rrr = (await save(u, 'movie', 'in-rrr')).entryId;
    ids.drishyam = (await save(u, 'movie', 'in-drishyam-ml')).entryId;
    ids.familyman = (await save(u, 'tv', 'in-familyman')).entryId;
    ids.bear = (await save(u, 'tv', 'us-thebear')).entryId;
    ids.frieren = (await save(u, 'tv', 'jp-frieren')).entryId;
    ids.spirited = (await save(u, 'movie', 'jp-spiritedaway', 'completed')).entryId;
    ids.blueeye = (await save(u, 'tv', 'us-blueeyesamurai')).entryId;
    ids.dark = (await save(u, 'tv', 'de-dark')).entryId;
    await updateEntry(u, ids.reply, { rating: 9 });
    await updateEntry(u, ids.parasite, { rating: 8 });
    await updateEntry(u, ids.pachinko, { rating: 7.5 });
    await saveText(u, ids.rrr, { field: 'notes', body: 'Interval block gave me chills', baseVersion: 0 });
  });

  const run = (q: Record<string, unknown>) => listLibrary(u, parseFilters(q), TODAY);

  it('“Completed Korean series rated at least 8”', async () => {
    const r = await run({ countries: 'KR', kinds: 'tv', statuses: 'completed', ratingMin: 8 });
    expect(r.items.map((i) => i.title)).toEqual(['Reply 1988']);
  });

  it('“Korean series rated at least 8” includes the in-progress drama with my note excerpt', async () => {
    const r = await run({ countries: 'KR', kinds: 'tv', ratingMin: 8 });
    const titles = r.items.map((i) => i.title).sort();
    expect(titles).toEqual(['Crash Landing on You', 'Reply 1988']);
    expect(r.items.find((i) => i.title === 'Crash Landing on You')?.notesExcerpt).toContain('Captain Ri');
  });

  it('“Indian movies with notes”', async () => {
    const r = await run({ countries: 'IN', kinds: 'movie', hasNotes: true });
    expect(r.items.map((i) => i.title)).toEqual(['RRR']);
  });

  it('Indian covers several languages and industries', async () => {
    const r = await run({ countries: 'IN' });
    const langs = new Set(r.items.map((i) => i.originalLanguage));
    expect(langs).toEqual(new Set(['hi', 'te', 'ml']));
    const telugu = await run({ countries: 'IN', languages: 'te' });
    expect(telugu.items.map((i) => i.title)).toEqual(['RRR']);
  });

  it('“Unwatched anime in my weekend collection”', async () => {
    const { id } = await createCollection(u, { name: 'Weekend' });
    await setEntryCollections(u, ids.frieren, [id]);
    await setEntryCollections(u, ids.spirited, [id]);
    await setEntryCollections(u, ids.blueeye, [id]);
    const r = await run({ anime: 'only', statuses: 'plan_to_watch', collections: id });
    expect(r.items.map((i) => i.title)).toEqual(["Frieren: Beyond Journey's End"]);
  });

  it('overlapping categories do not exclude each other', async () => {
    const korean = (await run({ countries: 'KR' })).items.map((i) => i.title);
    const american = (await run({ countries: 'US' })).items.map((i) => i.title);
    expect(korean).toContain('Pachinko');
    expect(american).toContain('Pachinko');
    // English language alone never makes a title American (Dark is German; Spirited Away is Japanese).
    expect(american).not.toContain('Dark');
    // Anime is not a country: Frieren is both Japanese and anime; Blue Eye Samurai is animation but not anime.
    const anime = (await run({ anime: 'only' })).items.map((i) => i.title);
    expect(anime).toEqual(expect.arrayContaining(["Frieren: Beyond Journey's End", 'Spirited Away']));
    expect(anime).not.toContain('Blue Eye Samurai');
    const animation = (await run({ animation: 'only' })).items.map((i) => i.title);
    expect(animation).toContain('Blue Eye Samurai');
  });

  it('a personal correction changes my categories without touching catalog data', async () => {
    await updateEntry(u, ids.blueeye, { overrideIsAnime: true });
    expect((await run({ anime: 'only' })).items.map((i) => i.title)).toContain('Blue Eye Samurai');
    const [cat] = await db()<{ is_anime: boolean }[]>`select t.is_anime from titles t join library_entries le on le.title_id = t.id where le.id = ${ids.blueeye}`;
    expect(cat.is_anime).toBe(false);
    await updateEntry(u, ids.blueeye, { overrideIsAnime: null });
  });

  it('library search covers notes and labels the match', async () => {
    const r = await run({ q: 'interval block' });
    expect(r.items).toHaveLength(1);
    expect(r.items[0].matched).toEqual(['notes']);
    expect(r.items[0].matchSnippet).toContain('Interval block');
    await setEntryTags(u, ids.dark, ['mind-bender']);
    const t = await run({ q: 'mind-bend' });
    expect(t.items[0].matched).toEqual(['tag']);
  });

  it('unrated titles sort last in both directions', async () => {
    const desc = (await run({ sort: 'rating', dir: 'desc' })).items;
    const asc = (await run({ sort: 'rating', dir: 'asc' })).items;
    expect(desc[0].rating).toBe(9);
    expect(desc.at(-1)!.rating).toBeNull();
    expect(asc[0].rating).toBe(7.5);
    expect(asc.at(-1)!.rating).toBeNull();
    const unrated = await run({ rated: 'unrated' });
    expect(unrated.items.every((i) => i.rating === null)).toBe(true);
  });

  it('bulk status changes apply only to my selected entries', async () => {
    const r = await bulkUpdate(u, { entryIds: [ids.rrr, ids.drishyam], action: { type: 'status', status: 'on_hold' } });
    expect(r.updated).toBe(2);
    const holds = await run({ statuses: 'on_hold' });
    expect(holds.items.map((i) => i.title).sort()).toEqual(['Drishyam', 'RRR']);
  });
});
