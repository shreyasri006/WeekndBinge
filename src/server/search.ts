import 'server-only';
import { db, withUser } from './db';
import { primaryProvider } from './providers';
import { normalizeForSearch } from './providers/demo';
import type { SearchPage, SearchResult } from './providers/types';
import { rateLimit } from './ratelimit';
import { titleKey } from './catalog';

const SEARCH_CACHE_MS = 6 * 60 * 60 * 1000;

export type SearchType = 'multi' | 'movie' | 'tv' | 'person';

export interface AnnotatedResult {
  key: string;
  result: SearchResult;
  library: { entryId: string; status: string; rating: number | null } | null;
  sameNameCount: number; // other results on this page with the same display title
}

export interface LibraryMatch {
  entryId: string;
  titleId: string;
  key: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  kind: 'movie' | 'tv';
  posterPath: string | null;
  status: string;
  rating: number | null;
  source: string;
}

export async function searchEverything(userId: string, q: string, type: SearchType, page: number) {
  const provider = primaryProvider();
  await rateLimit(`search:${userId}`, 90, 60);

  const cacheKey = `${provider.id}:search:${type}:${page}:${normalizeForSearch(q)}`;
  let data: SearchPage | null = null;
  let providerError: unknown = null;
  const cached = await db()<{ payload: SearchPage; fetched_at: string }[]>`
    select payload, fetched_at from provider_cache where key = ${cacheKey}`;
  if (cached[0] && Date.now() - new Date(cached[0].fetched_at).getTime() < SEARCH_CACHE_MS && provider.isLive) {
    data = cached[0].payload;
  } else {
    try {
      data = await provider.search(q, { type, page });
      if (provider.isLive) {
        await db()`insert into provider_cache (key, payload, fetched_at) values (${cacheKey}, ${db().json(data as never)}, now())
                   on conflict (key) do update set payload = excluded.payload, fetched_at = now()`;
      }
    } catch (err) {
      providerError = err;
      if (cached[0]) data = cached[0].payload; // stale but better than nothing
    }
  }

  const results = data?.results ?? [];
  const titleResults = results.filter((r) => r.kind === 'title');
  const membership = new Map<string, AnnotatedResult['library']>();
  if (titleResults.length) {
    const rows = await withUser(userId, (tx) => tx<{ provider: string; media_type: string; external_id: string; entry_id: string; status: string; rating: number | null }[]>`
      select ti.provider, ti.media_type, ti.external_id, le.id as entry_id, le.status, le.rating
      from title_identities ti
      join library_entries le on le.title_id = ti.title_id and le.user_id = ${userId}
      join unnest(${titleResults.map((r) => r.provider)}::text[], ${titleResults.map((r) => (r as { mediaType: string }).mediaType)}::text[], ${titleResults.map((r) => r.externalId)}::text[])
        as want(provider, media_type, external_id)
        on want.provider = ti.provider and want.media_type = ti.media_type and want.external_id = ti.external_id`);
    for (const r of rows) {
      membership.set(titleKey(r.provider, r.media_type, r.external_id), { entryId: r.entry_id, status: r.status, rating: r.rating });
    }
  }

  const nameCounts = new Map<string, number>();
  for (const r of titleResults) {
    const k = normalizeForSearch((r as { title: string }).title);
    nameCounts.set(k, (nameCounts.get(k) ?? 0) + 1);
  }

  const annotated: AnnotatedResult[] = results.map((r) => {
    if (r.kind === 'person') {
      return { key: `${r.provider}-${r.externalId}`, result: r, library: null, sameNameCount: 0 };
    }
    const key = titleKey(r.provider, r.mediaType, r.externalId);
    return {
      key,
      result: r,
      library: membership.get(key) ?? null,
      sameNameCount: (nameCounts.get(normalizeForSearch(r.title)) ?? 1) - 1,
    };
  });

  return {
    provider: { id: provider.id, label: provider.label, isLive: provider.isLive },
    results: annotated,
    page: data?.page ?? page,
    totalPages: data?.totalPages ?? 0,
    totalResults: data?.totalResults ?? 0,
    error: providerError ? describeError(providerError) : null,
    servedFromCache: Boolean(providerError && data),
  };
}

function describeError(err: unknown): string {
  if (err && typeof err === 'object' && 'userMessage' in err && typeof (err as { userMessage: unknown }).userMessage === 'function') {
    return (err as { userMessage: () => string }).userMessage();
  }
  return 'Search is unavailable right now.';
}

/** Titles already in the user's library that match the query (including manual entries). */
export async function searchLibraryTitles(userId: string, q: string, limit = 6): Promise<LibraryMatch[]> {
  const like = `%${q.toLowerCase().replace(/[%_\\]/g, '\\$&')}%`;
  return withUser(userId, (tx) => tx<LibraryMatch[]>`
    select le.id as "entryId", t.id as "titleId",
           coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
           t.display_title as title, t.original_title as "originalTitle", t.release_year as year, t.kind,
           t.poster_path as "posterPath", le.status, le.rating, t.source
    from library_entries le
    join titles t on t.id = le.title_id
    left join title_identities ti on ti.title_id = t.id and ti.is_primary
    where le.user_id = ${userId}
      and (lower(t.display_title) like ${like} or lower(coalesce(t.original_title, '')) like ${like}
           or exists (select 1 from title_alt_titles a where a.title_id = t.id and lower(a.title) like ${like}))
    order by le.updated_at desc
    limit ${limit}`);
}
