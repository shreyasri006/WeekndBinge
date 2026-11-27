import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { db, withUser } from '@/server/db';
import { ensureProviderTitle, parseTitleKey, upsertProviderTitle } from '@/server/catalog';
import { getProvider } from '@/server/providers';
import { saveEntry, saveText, updateEntry, listLibrary } from '@/server/library';
import { getTitleDetail } from '@/server/titles';
import { parseFilters } from '@/lib/filters';
import type { ProviderTitle } from '@/server/providers/types';
import { createUser, TODAY } from './helpers';

function fakeTitle(mediaType: 'movie' | 'tv', id: string, title: string): ProviderTitle {
  return {
    provider: 'tmdb', mediaType, externalId: id, title, originalTitle: title, originalLanguage: 'en', overview: null, tagline: null,
    releaseDate: '2010-01-01', lastAirDate: null, runtime: mediaType === 'movie' ? 100 : null, episodeRuntime: null, status: null, format: null,
    numberOfSeasons: null, numberOfEpisodes: null, posterPath: null, backdropPath: null, voteAverage: null, voteCount: null, homepage: null,
    genres: [], originCountries: [], productionCountries: [], spokenLanguages: [], altTitles: [], keywordIds: [], externalIds: {},
    cast: [{ personExternalId: '77', name: 'No Portrait Person', originalName: null, profilePath: null, character: null, job: null, department: 'Acting', isVoice: false, episodeCount: null, order: 0 }],
    crew: [], seasons: [], videos: [], recommendations: [], similar: [], episodeGroupCount: 0,
  };
}

describe('title identity and ingestion', () => {
  let user: string;
  beforeAll(async () => {
    user = await createUser('catalog@example.com');
  });
  afterEach(() => {
    delete process.env.STUB_DEMO_FAIL;
  });

  it('movie 1396 and tv 1396 are different titles', async () => {
    const m = await upsertProviderTitle(fakeTitle('movie', '1396', 'A Movie'));
    const t = await upsertProviderTitle(fakeTitle('tv', '1396', 'A Show'));
    expect(m).not.toBe(t);
    const again = await upsertProviderTitle(fakeTitle('movie', '1396', 'A Movie (renamed)'));
    expect(again).toBe(m);
  });

  it('keys parse into provider + media type + id', () => {
    expect(parseTitleKey('tmdb-tv-1396')).toEqual({ kind: 'provider', provider: 'tmdb', mediaType: 'tv', externalId: '1396' });
    expect(parseTitleKey('demo-movie-kr-parasite')).toMatchObject({ externalId: 'kr-parasite' });
    expect(parseTitleKey('imdb-tt123')).toBeNull();
  });

  it('remakes with the same name stay separate', async () => {
    const kr = await ensureProviderTitle('demo', 'movie', 'kr-oldboy');
    const us = await ensureProviderTitle('demo', 'movie', 'us-oldboy');
    expect(kr.titleId).not.toBe(us.titleId);
  });

  it('missing portraits and fields are stored as unknown, not guessed', async () => {
    const id = await upsertProviderTitle(fakeTitle('movie', '555', 'Sparse'));
    const d = await getTitleDetail(user, id, TODAY);
    expect(d.cast[0].profilePath).toBeNull();
    expect(d.title.countries).toEqual([]);
    expect(d.title.externalRating).toBeNull();
  });

  it('a provider refresh never overwrites personal data', async () => {
    const { titleId } = await ensureProviderTitle('demo', 'movie', 'in-rrr');
    const { entry } = await saveEntry(user, titleId);
    await updateEntry(user, entry.id, { rating: 9, status: 'completed' });
    await saveText(user, entry.id, { field: 'notes', body: 'Naatu Naatu in the cinema', baseVersion: 0 });
    const pt = await getProvider('demo').getTitle('movie', 'in-rrr');
    await upsertProviderTitle({ ...pt, overview: 'Refreshed synopsis' });
    const rows = await withUser(user, (tx) => tx<{ rating: number; notes: string; status: string }[]>`select rating, notes, status from library_entries where id = ${entry.id}`);
    expect(rows[0]).toMatchObject({ rating: 9, notes: 'Naatu Naatu in the cinema', status: 'completed' });
  });

  it('a failed provider request still shows existing personal data', async () => {
    const { titleId } = await ensureProviderTitle('demo', 'tv', 'kr-mymister');
    const { entry } = await saveEntry(user, titleId, { status: 'watching' });
    await saveText(user, entry.id, { field: 'notes', body: 'the walk home scenes', baseVersion: 0 });
    await db()`update titles set details_fetched_at = now() - interval '30 days' where id = ${titleId}`;
    process.env.STUB_DEMO_FAIL = 'all';
    const r = await ensureProviderTitle('demo', 'tv', 'kr-mymister');
    expect(r.stale).toBe(true);
    expect(r.refreshError).toBeTruthy();
    const d = await getTitleDetail(user, r.titleId, TODAY);
    expect(d.entry?.notes).toBe('the walk home scenes');
    const lib = await listLibrary(user, parseFilters({ q: 'walk home' }), TODAY);
    expect(lib.total).toBe(1);
  });

  it('an uncached title with the provider down fails clearly', async () => {
    process.env.STUB_DEMO_FAIL = 'title';
    await expect(ensureProviderTitle('demo', 'movie', 'th-badgenius')).rejects.toMatchObject({ kind: 'unavailable' });
  });
});
