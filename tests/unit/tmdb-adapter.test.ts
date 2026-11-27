import { describe, expect, it, vi } from 'vitest';
import { createTmdbProvider } from '@/server/providers/tmdb';
import { ProviderError } from '@/server/providers/types';
import { redactString } from '@/server/log';

function res(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

describe('TMDB adapter', () => {
  it('maps multi search results and keeps movie and tv identities distinct', async () => {
    const fetchImpl = vi.fn(async () =>
      res(200, {
        page: 1, total_pages: 1, total_results: 3,
        results: [
          { media_type: 'movie', id: 1396, title: 'Same Id Movie', original_title: 'X', release_date: '2001-02-03', genre_ids: [18], original_language: 'en' },
          { media_type: 'tv', id: 1396, name: 'Breaking Bad', original_name: 'Breaking Bad', first_air_date: '2008-01-20', origin_country: ['US'], genre_ids: [18] },
          { media_type: 'person', id: 17419, name: 'Bryan Cranston', known_for_department: 'Acting', known_for: [{ name: 'Breaking Bad' }] },
        ],
      }),
    );
    const p = createTmdbProvider({ token: 't', fetchImpl: fetchImpl as unknown as typeof fetch, sleep: async () => {} });
    const r = await p.search('bb', { type: 'multi', page: 1 });
    expect(r.results).toHaveLength(3);
    const [m, t, person] = r.results;
    expect(m.kind === 'title' && m.mediaType).toBe('movie');
    expect(t.kind === 'title' && t.mediaType).toBe('tv');
    expect(t.kind === 'title' && t.year).toBe(2008);
    expect(person.kind).toBe('person');
    const call = (fetchImpl.mock.calls[0] as unknown as [URL, RequestInit])[0];
    expect(String(call)).toContain('/search/multi');
    expect((fetchImpl.mock.calls[0] as unknown as [URL, { headers: Record<string, string> }])[1].headers.authorization).toBe('Bearer t');
  });

  it('retries after a 429 and then succeeds', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(res(429, {}, { 'retry-after': '1' }))
      .mockResolvedValueOnce(res(200, { page: 1, total_pages: 0, total_results: 0, results: [] }));
    const p = createTmdbProvider({ token: 't', fetchImpl, sleep: async () => {} });
    await expect(p.search('x', { type: 'movie', page: 1 })).resolves.toMatchObject({ results: [] });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('surfaces persistent rate limits, outages, and 404s as typed errors', async () => {
    const limited = createTmdbProvider({ token: 't', fetchImpl: vi.fn(async () => res(429, {})), sleep: async () => {} });
    await expect(limited.search('x', { type: 'movie', page: 1 })).rejects.toMatchObject({ kind: 'rate_limited' });
    const down = createTmdbProvider({ token: 't', fetchImpl: vi.fn(async () => res(503, {})), sleep: async () => {} });
    await expect(down.getTitle('movie', '1')).rejects.toBeInstanceOf(ProviderError);
    const missing = createTmdbProvider({ token: 't', fetchImpl: vi.fn(async () => res(404, {})), sleep: async () => {} });
    await expect(missing.getTitle('tv', '999')).rejects.toMatchObject({ kind: 'not_found' });
    const offline = createTmdbProvider({ token: 't', fetchImpl: vi.fn(async () => { throw new TypeError('fetch failed'); }), sleep: async () => {} });
    await expect(offline.getPerson('1')).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('handles missing fields without inventing values', async () => {
    const p = createTmdbProvider({
      token: 't',
      fetchImpl: vi.fn(async () => res(200, { id: 5, title: 'Sparse', vote_count: 0, vote_average: 0, credits: { cast: [{ id: 9, name: 'No Photo', profile_path: null, character: '' }] } })),
      sleep: async () => {},
    });
    const t = await p.getTitle('movie', '5');
    expect(t.releaseDate).toBeNull();
    expect(t.runtime).toBeNull();
    expect(t.voteAverage).toBeNull();
    expect(t.originalLanguage).toBeNull();
    expect(t.originCountries).toEqual([]);
    expect(t.cast[0].profilePath).toBeNull();
    expect(t.cast[0].character).toBeNull();
  });

  it('never logs credentials', () => {
    expect(redactString('GET https://api.themoviedb.org/3/movie/1?api_key=SECRET123')).not.toContain('SECRET123');
    expect(redactString('Authorization: Bearer abc.def.ghi')).not.toContain('abc.def.ghi');
    expect(redactString('user me@example.com')).not.toContain('me@example.com');
  });
});
