'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search as SearchIcon, X, Clock, Plus, Loader2, Users } from 'lucide-react';
import { api } from '@/lib/client/api';
import { keys, safeGet, safeSet, safeRemove } from '@/lib/client/storage';
import { useSession } from '@/components/providers';
import { EmptyState, ErrorNote, OfflineNote, Portrait, Poster, RatingBadge, RowSkeleton, Stamp, StatusChip, cx, kindLabel } from '@/components/ui';
import { QuickAdd } from '@/components/quick-add';
import { countryName, languageName } from '@/lib/classification';
import type { WatchStatus } from '@/lib/config';
import type { AnnotatedResult, LibraryMatch } from '@/server/search';

type SearchType = 'multi' | 'movie' | 'tv' | 'person';
const TYPES: { id: SearchType; label: string }[] = [
  { id: 'multi', label: 'Everything' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'Series' },
  { id: 'person', label: 'People' },
];

interface SearchResponse {
  provider: { id: string; label: string; isLive: boolean };
  results: AnnotatedResult[];
  library: LibraryMatch[];
  page: number;
  totalPages: number;
  totalResults: number;
  error: string | null;
  servedFromCache: boolean;
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, online } = useSession();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [type, setType] = useState<SearchType>((params.get('type') as SearchType) || 'multi');
  const debounced = useDebounced(q.trim(), 300);
  const inputRef = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    try {
      setRecent(JSON.parse(safeGet(keys.recent(user.id)) ?? '[]'));
    } catch {
      setRecent([]);
    }
  }, [user.id]);

  useEffect(() => {
    const sp = new URLSearchParams();
    if (debounced) sp.set('q', debounced);
    if (type !== 'multi') sp.set('type', type);
    router.replace(`/search${sp.size ? `?${sp}` : ''}`, { scroll: false });
  }, [debounced, type, router]);

  const query = useInfiniteQuery({
    queryKey: ['search', debounced, type],
    enabled: debounced.length > 0,
    initialPageParam: 1,
    // React Query keys each query by its text; the AbortSignal cancels superseded requests,
    // so a slow response for an old query can never replace newer results.
    queryFn: ({ pageParam, signal }) =>
      api<SearchResponse>(`/api/search?q=${encodeURIComponent(debounced)}&type=${type}&page=${pageParam}`, { signal }),
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    staleTime: 5 * 60_000,
    networkMode: 'online',
  });

  // Remember searches that produced a click or a result set.
  useEffect(() => {
    if (!debounced || !query.data?.pages[0]?.results.length) return;
    setRecent((prev) => {
      const next = [debounced, ...prev.filter((r) => r.toLowerCase() !== debounced.toLowerCase())].slice(0, 8);
      safeSet(keys.recent(user.id), JSON.stringify(next));
      return next;
    });
  }, [debounced, query.data, user.id]);

  const first = query.data?.pages[0];
  const results = useMemo(() => query.data?.pages.flatMap((p) => p.results) ?? [], [query.data]);
  const libraryMatches = first?.library ?? [];

  // Incremental loading when the sentinel scrolls into view.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [query]);

  return (
    <div className="mx-auto max-w-[880px]">
      <h1 className="sr-only">Search</h1>
      <div className="sticky top-14 z-20 -mx-4 bg-paper/95 px-4 pb-3 pt-1 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0 lg:pt-2">
        <label htmlFor="search" className="sr-only">
          Search movies, series, anime and people
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" aria-hidden />
          <input
            ref={inputRef}
            id="search"
            type="search"
            autoFocus
            autoComplete="off"
            enterKeyHint="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Titles in any language, or people"
            className="h-14 w-full rounded-[14px] border border-line bg-surface pl-12 pr-12 font-display text-[19px] text-ink shadow-lift placeholder:font-sans placeholder:text-[16px] placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
          {q && (
            <button className="icon-btn absolute right-1.5 top-1/2 -translate-y-1/2" onClick={() => { setQ(''); inputRef.current?.focus(); }} aria-label="Clear search">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="scrollbar-none mt-3 flex gap-2 overflow-x-auto" role="group" aria-label="Filter by type">
          {TYPES.map((t) => (
            <button key={t.id} className="chip shrink-0" aria-pressed={type === t.id} onClick={() => setType(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!debounced && (
        <div className="mt-4">
          {recent.length > 0 ? (
            <section aria-labelledby="recent-h">
              <div className="flex items-center justify-between">
                <h2 id="recent-h" className="text-[13px] font-semibold text-muted">
                  Recent searches
                </h2>
                <button
                  className="text-[13px] font-semibold text-muted hover:text-ink"
                  onClick={() => {
                    safeRemove(keys.recent(user.id));
                    setRecent([]);
                  }}
                >
                  Clear history
                </button>
              </div>
              <ul className="mt-2 divide-y divide-line">
                {recent.map((r) => (
                  <li key={r}>
                    <button className="flex min-h-[48px] w-full items-center gap-3 text-left text-[15px] hover:text-accent" onClick={() => setQ(r)}>
                      <Clock className="h-4 w-4 text-faint" aria-hidden />
                      {r}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <EmptyState
              title="Find something to keep"
              body="Search Korean dramas, Indian films, anime, and anything else. Original-language titles work too, like 기생충 or 千と千尋."
            />
          )}
        </div>
      )}

      {debounced && (
        <div className="mt-3 space-y-6">
          {first && !first.provider.isLive && (
            <p className="rounded-stub border border-dashed border-hold/60 bg-hold/5 px-4 py-2.5 text-[13px]">
              <strong>Demo data.</strong> These results come from a small built-in sample set, not TMDB. Add a TMDB token to search the full catalog.
            </p>
          )}
          {!online && <OfflineNote>Global search needs a connection. Titles already in your library are listed below when available.</OfflineNote>}
          {first?.error && <ErrorNote message={`${first.error}${first.servedFromCache ? ' Showing earlier results.' : ''}`} onRetry={() => query.refetch()} />}
          {query.isError && <ErrorNote message={(query.error as Error).message} onRetry={() => query.refetch()} />}

          {libraryMatches.length > 0 && (
            <section aria-labelledby="lib-h">
              <h2 id="lib-h" className="mb-2 text-[13px] font-semibold text-muted">
                Already in your library
              </h2>
              <ul className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                {libraryMatches.map((m) => (
                  <li key={m.entryId} className="w-[104px] shrink-0">
                    <Link href={`/title/${m.key}`} className="group block">
                      <Poster path={m.posterPath} title={m.title} year={m.year} sizes="104px" />
                      <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{m.title}</p>
                      <p className="num text-[12px] text-muted">{m.year ?? 'Year unknown'}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {query.isPending && <RowSkeleton count={6} />}

          {first && results.length === 0 && !first.error && (
            <EmptyState
              title={`No matches for “${debounced}”`}
              body="Try the original-language title, a romanized spelling, or fewer words. Some titles aren't in the catalog at all."
              action={
                <Link className="btn-quiet" href={`/add?title=${encodeURIComponent(debounced)}`}>
                  <Plus className="h-4 w-4" aria-hidden /> Add it manually
                </Link>
              }
            />
          )}

          {results.length > 0 && (
            <section aria-labelledby="res-h">
              <h2 id="res-h" className="mb-1 text-[13px] font-semibold text-muted">
                <span className="num">{first?.totalResults.toLocaleString()}</span> results from {first?.provider.isLive ? 'TMDB' : 'demo data'}
              </h2>
              <ul className="divide-y divide-line">
                {results.map((r) => (r.result.kind === 'person' ? <PersonRow key={r.key} r={r} /> : <TitleRow key={r.key} r={r} />))}
              </ul>
              <div ref={sentinel} />
              {query.isFetchingNextPage && (
                <p className="flex items-center justify-center gap-2 py-6 text-[14px] text-muted">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading more
                </p>
              )}
              {query.hasNextPage && !query.isFetchingNextPage && (
                <div className="flex justify-center py-6">
                  <button className="btn-quiet" onClick={() => query.fetchNextPage()}>
                    Load more results
                  </button>
                </div>
              )}
              <div className="mt-6 rounded-stub border border-line bg-surface px-4 py-4 text-[14px] text-muted">
                Not seeing it? The catalog doesn't have every title.{' '}
                <Link href={`/add?title=${encodeURIComponent(debounced)}`} className="font-semibold text-accent hover:underline">
                  Add “{debounced}” manually
                </Link>
                .
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function TitleRow({ r }: { r: AnnotatedResult }) {
  const t = r.result as Extract<AnnotatedResult['result'], { kind: 'title' }>;
  const showOriginal = t.originalTitle && t.originalTitle.toLowerCase() !== t.title.toLowerCase();
  const meta = [
    kindLabel(t.mediaType),
    t.isAnimation && t.originalLanguage === 'ja' ? 'Anime' : t.isAnimation ? 'Animation' : null,
    t.originCountries.length ? t.originCountries.map(countryName).join(', ') : null,
    t.originalLanguage ? languageName(t.originalLanguage) : null,
  ].filter(Boolean);
  return (
    <li className="relative flex gap-4 py-4">
      <Link href={`/title/${r.key}`} className="relative w-[76px] shrink-0 sm:w-[88px]" tabIndex={-1} aria-hidden>
        <Poster path={t.posterPath} title={t.title} year={t.year} sizes="88px" />
        {r.library && <Stamp className="absolute -right-3 -top-3" />}
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/title/${r.key}`} className="group block">
          <h3 className="font-display text-[18px] font-medium leading-snug group-hover:text-accent">
            {t.title} <span className="num font-sans text-[14px] font-normal text-muted">{t.year ?? 'Year unknown'}</span>
          </h3>
          {showOriginal && (
            <p className="mt-0.5 text-[14px] text-muted" lang={t.originalLanguage ?? undefined}>
              {t.originalTitle}
            </p>
          )}
        </Link>
        <p className="mt-1 text-[13px] text-muted">{meta.join(' · ')}</p>
        {r.sameNameCount > 0 && (
          <p className="mt-1 text-[12px] font-semibold text-hold">
            {r.sameNameCount === 1 ? 'Another result has this name.' : `${r.sameNameCount} other results have this name.`} Check the year and country.
          </p>
        )}
        {t.overview && <p className="mt-1.5 line-clamp-2 text-[14px] text-muted">{t.overview}</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-3">
          <QuickAdd titleKey={r.key} title={t.title} saved={Boolean(r.library)} size="sm" />
          {r.library && (
            <>
              <StatusChip status={r.library.status as WatchStatus} />
              <RatingBadge value={r.library.rating} size="sm" />
            </>
          )}
        </div>
      </div>
    </li>
  );
}

function PersonRow({ r }: { r: AnnotatedResult }) {
  const p = r.result as Extract<AnnotatedResult['result'], { kind: 'person' }>;
  return (
    <li>
      <Link href={`/person/${r.key}`} className="group flex items-center gap-4 py-3">
        <div className="w-14 shrink-0">
          <Portrait path={p.profilePath} name={p.name} className="!aspect-square !rounded-full" />
        </div>
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[16px] font-semibold group-hover:text-accent">
            <Users className="h-3.5 w-3.5 text-faint" aria-hidden />
            {p.name}
          </h3>
          <p className={cx('text-[13px] text-muted')}>
            {[p.department, p.knownFor.length ? `Known for ${p.knownFor.join(', ')}` : null].filter(Boolean).join(' · ')}
          </p>
        </div>
      </Link>
    </li>
  );
}
