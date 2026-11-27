'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { toast } from 'sonner';
import { LayoutGrid, List, SlidersHorizontal, ArrowDownUp, Search, X, CheckSquare, Bookmark, Loader2, Rows3, Rows2, Plus } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useSession } from '../providers';
import { EmptyState, ErrorNote, OfflineNote, PosterGridSkeleton, RowSkeleton, cx } from '../ui';
import { LibraryCard, LibraryRow, QuickRateDialog } from './cards';
import { ActiveFilters, FilterDialog, ShortcutBar, useFacets, type Filters } from './filters';
import { BulkBar } from './bulk-bar';
import { SORTS, SORT_LABEL, activeFilterCount, filtersToSearchParams, type SortKey } from '@/lib/filters';
import type { LibraryItem } from '@/server/library';
import type { LibraryPage } from '@/lib/client/hooks';

const PAGE_SIZE = 60;

export function LibraryView({
  filters,
  onFiltersChange,
  fixed,
  emptyAction,
  showShortcuts = true,
  showSavedViews = true,
}: {
  filters: Filters;
  onFiltersChange: (f: Filters) => void;
  fixed?: Filters; // filters that can't be removed (e.g. on a collection page)
  emptyAction?: React.ReactNode;
  showShortcuts?: boolean;
  showSavedViews?: boolean;
}) {
  const { preferences, setPreference, online } = useSession();
  const view = preferences.libraryView ?? 'grid';
  const density = preferences.density ?? 'comfortable';
  const sort = (filters.sort ?? preferences.librarySort ?? 'added') as SortKey;
  const dir = filters.dir ?? preferences.libraryDir ?? (sort === 'title' ? 'asc' : 'desc');
  const [filterOpen, setFilterOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rateItem, setRateItem] = useState<LibraryItem | null>(null);
  const [q, setQ] = useState(filters.q ?? '');
  const facets = useFacets();

  useEffect(() => setQ(filters.q ?? ''), [filters.q]);
  useEffect(() => {
    const t = setTimeout(() => {
      if ((filters.q ?? '') !== q) onFiltersChange({ ...filters, q: q || undefined });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const effective = useMemo(() => ({ ...filters, ...fixed, sort, dir }), [filters, fixed, sort, dir]);
  const paramString = filtersToSearchParams({ ...effective, page: undefined }).toString();

  const query = useInfiniteQuery({
    queryKey: ['library', paramString],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => api<LibraryPage>(`/api/library?${paramString}&page=${pageParam}&pageSize=${PAGE_SIZE}`, { signal }),
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    placeholderData: (prev) => prev,
  });

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const total = query.data?.pages[0]?.total ?? null;
  const filterCount = activeFilterCount(filters);
  const anyFilter = filterCount > 0 || Boolean(filters.q);

  const toggleSelect = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
          <label htmlFor="lib-search" className="sr-only">
            Search your library, tags, reviews and notes
          </label>
          <input
            id="lib-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search titles, tags, notes…"
            className="field !rounded-full !pl-9 !pr-9"
          />
          {q && (
            <button className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:text-ink" onClick={() => setQ('')} aria-label="Clear library search">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button className="btn-quiet !px-3.5" onClick={() => setFilterOpen(true)} aria-label={`Filters${filterCount ? `, ${filterCount} active` : ''}`}>
          <SlidersHorizontal className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Filters</span>
          {filterCount > 0 && <span className="num flex h-5 min-w-[20px] items-center justify-center rounded-full bg-accent px-1 text-[11px] text-accent-ink">{filterCount}</span>}
        </button>
        <Menu.Root>
          <Menu.Trigger className="btn-quiet !px-3.5" aria-label={`Sort: ${SORT_LABEL[sort]}`}>
            <ArrowDownUp className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{SORT_LABEL[sort]}</span>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="end" sideOffset={6} className="anim-in z-50 min-w-[220px] rounded-stub border border-line bg-surface p-1 shadow-pop">
              <Menu.RadioGroup
                value={sort}
                onValueChange={(v) => {
                  setPreference('librarySort', v);
                  const nextDir = v === 'title' ? 'asc' : 'desc';
                  setPreference('libraryDir', nextDir);
                  onFiltersChange({ ...filters, sort: v as SortKey, dir: nextDir });
                }}
              >
                {SORTS.map((s) => (
                  <Menu.RadioItem key={s} value={s} className="flex min-h-[40px] cursor-pointer items-center justify-between gap-4 rounded-md px-3 text-[14px] outline-none data-[highlighted]:bg-accent-soft data-[state=checked]:font-semibold data-[state=checked]:text-accent">
                    {SORT_LABEL[s]}
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
              <Menu.Separator className="my-1 h-px bg-line" />
              <Menu.Item
                onSelect={() => {
                  const next = dir === 'asc' ? 'desc' : 'asc';
                  setPreference('libraryDir', next);
                  onFiltersChange({ ...filters, sort, dir: next });
                }}
                className="flex min-h-[40px] cursor-pointer items-center rounded-md px-3 text-[14px] outline-none data-[highlighted]:bg-accent-soft"
              >
                {dir === 'asc' ? 'Ascending' : 'Descending'} · switch
              </Menu.Item>
              <p className="px-3 py-2 text-[11px] leading-snug text-faint">Unrated titles, unknown release dates, and never-watched titles always sort last.</p>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <div className="flex rounded-full border border-line bg-surface p-0.5" role="radiogroup" aria-label="Layout">
          <button role="radio" aria-checked={view === 'grid'} aria-label="Poster grid" className={cx('flex h-10 w-10 items-center justify-center rounded-full', view === 'grid' ? 'bg-ink text-paper' : 'text-muted')} onClick={() => setPreference('libraryView', 'grid')}>
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button role="radio" aria-checked={view === 'list'} aria-label="Compact list" className={cx('flex h-10 w-10 items-center justify-center rounded-full', view === 'list' ? 'bg-ink text-paper' : 'text-muted')} onClick={() => setPreference('libraryView', 'list')}>
            <List className="h-4 w-4" />
          </button>
        </div>
        {view === 'grid' && (
          <button className="icon-btn hidden sm:inline-flex" onClick={() => setPreference('density', density === 'compact' ? 'comfortable' : 'compact')} aria-label={density === 'compact' ? 'Show note excerpts on cards' : 'Compact cards'} title={density === 'compact' ? 'Comfortable' : 'Compact'}>
            {density === 'compact' ? <Rows2 className="h-4 w-4" /> : <Rows3 className="h-4 w-4" />}
          </button>
        )}
      </div>

      {showShortcuts && (
        <div className="mt-3">
          <ShortcutBar filters={filters} onChange={onFiltersChange} />
        </div>
      )}
      {showSavedViews && <SavedViews filters={filters} onApply={onFiltersChange} />}

      <div className="mt-3">
        <ActiveFilters filters={filters} facets={facets.data} onChange={onFiltersChange} />
      </div>

      <div className="mb-3 mt-4 flex items-center justify-between gap-3">
        <p className="num text-[13px] font-semibold text-muted" aria-live="polite">
          {total === null ? ' ' : `${total.toLocaleString()} title${total === 1 ? '' : 's'}`}
          {query.isFetching && !query.isFetchingNextPage && total !== null && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" aria-label="Updating" />}
        </p>
        {items.length > 0 && (
          <button
            className={cx('flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold', selecting ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink')}
            onClick={() => {
              setSelecting((s) => !s);
              setSelected(new Set());
            }}
          >
            <CheckSquare className="h-4 w-4" aria-hidden /> {selecting ? 'Done selecting' : 'Select'}
          </button>
        )}
      </div>

      {!online && <OfflineNote>You&apos;re offline. Showing titles saved on this device; filters apply to what&apos;s cached.</OfflineNote>}
      {query.isError && !items.length && <ErrorNote message={(query.error as Error).message} onRetry={() => query.refetch()} />}

      {query.isPending ? (
        view === 'grid' ? <PosterGridSkeleton /> : <RowSkeleton />
      ) : items.length === 0 && !query.isError ? (
        anyFilter ? (
          <EmptyState
            title="Nothing matches"
            body={filters.q ? `No titles, tags, reviews, or notes contain “${filters.q}”.` : 'No titles fit these filters. Remove one or clear them all.'}
            action={
              <button className="btn-quiet" onClick={() => onFiltersChange({ sort: filters.sort, dir: filters.dir })}>
                Clear filters
              </button>
            }
          />
        ) : (
          emptyAction ?? (
            <EmptyState
              title="Your shelf is empty"
              body="Search for something you've watched or want to watch, and save it here."
              action={
                <Link href="/search" className="btn-primary">
                  <Search className="h-4 w-4" aria-hidden /> Find a title
                </Link>
              }
            />
          )
        )
      ) : view === 'grid' ? (
        <ul className={cx('grid gap-x-3 gap-y-4 sm:gap-x-4', density === 'compact' ? 'grid-cols-[repeat(auto-fill,minmax(120px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(140px,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(176px,1fr))]')}>
          {items.map((it) => (
            <LibraryCard key={it.entryId} item={it} compact={density === 'compact'} selecting={selecting} selected={selected.has(it.entryId)} onToggle={() => toggleSelect(it.entryId)} onRate={() => setRateItem(it)} />
          ))}
        </ul>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((it) => (
            <LibraryRow key={it.entryId} item={it} selecting={selecting} selected={selected.has(it.entryId)} onToggle={() => toggleSelect(it.entryId)} onRate={() => setRateItem(it)} />
          ))}
        </ul>
      )}

      {query.hasNextPage && (
        <div className="flex justify-center py-8">
          <button className="btn-quiet" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
            {query.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Show more
          </button>
        </div>
      )}

      <FilterDialog open={filterOpen} onOpenChange={setFilterOpen} filters={filters} onChange={onFiltersChange} facets={facets.data} resultCount={total} />
      <QuickRateDialog key={rateItem?.entryId ?? 'none'} item={rateItem} open={Boolean(rateItem)} onOpenChange={(o) => !o && setRateItem(null)} />
      {selecting && (
        <BulkBar
          selected={[...selected]}
          allIds={items.map((i) => i.entryId)}
          onSelectAll={() => setSelected(new Set(items.map((i) => i.entryId)))}
          onClear={() => setSelected(new Set())}
          onDone={() => {
            setSelected(new Set());
          }}
          facets={facets.data}
        />
      )}
    </div>
  );
}

function SavedViews({ filters, onApply }: { filters: Filters; onApply: (f: Filters) => void }) {
  const qc = useQueryClient();
  const views = useQuery({ queryKey: ['views'], queryFn: () => api<{ views: { id: string; name: string; filters: Filters }[] }>('/api/views') });
  const canSave = activeFilterCount(filters) > 0 || Boolean(filters.q);
  const list = views.data?.views ?? [];
  if (!list.length && !canSave) return null;
  return (
    <div className="scrollbar-none -mx-4 mt-2 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <Bookmark className="h-4 w-4 shrink-0 text-faint" aria-hidden />
      {list.map((v) => (
        <span key={v.id} className="inline-flex shrink-0 items-center rounded-full border border-dashed border-line bg-surface">
          <button className="h-8 pl-3 pr-1 text-[12px] font-semibold text-ink hover:text-accent" onClick={() => onApply({ ...v.filters })}>
            {v.name}
          </button>
          <button
            className="flex h-8 w-7 items-center justify-center rounded-full text-faint hover:text-danger"
            aria-label={`Delete saved view ${v.name}`}
            onClick={async () => {
              await api(`/api/views/${v.id}`, { method: 'DELETE' }).catch(() => {});
              void qc.invalidateQueries({ queryKey: ['views'] });
            }}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {canSave && (
        <button
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-semibold text-accent hover:underline"
          onClick={async () => {
            const name = window.prompt('Name this view', '');
            if (!name?.trim()) return;
            try {
              const { page: _p, pageSize: _ps, ...rest } = filters as Filters & { page?: number; pageSize?: number };
              void _p;
              void _ps;
              await api('/api/views', { method: 'POST', body: { name: name.trim(), filters: rest } });
              void qc.invalidateQueries({ queryKey: ['views'] });
              toast.success(`Saved view “${name.trim()}”`);
            } catch (err) {
              toast.error((err as Error).message);
            }
          }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden /> Save this view
        </button>
      )}
    </div>
  );
}
