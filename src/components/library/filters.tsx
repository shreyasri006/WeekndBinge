'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Popover from '@radix-ui/react-popover';
import { Info, X } from 'lucide-react';
import { api } from '@/lib/client/api';
import { STATUSES, STATUS_LABEL } from '@/lib/config';
import { CATEGORY_SHORTCUTS, INDIAN_LANGUAGES, countryName, languageName } from '@/lib/classification';
import type { ParsedLibraryFilters } from '@/lib/filters';
import { Dialog, cx } from '../ui';

export type Filters = Partial<ParsedLibraryFilters>;

export interface Facets {
  countries: { code: string; name: string; count: number }[];
  languages: { code: string; name: string; count: number }[];
  genres: { name: string; count: number }[];
  tags: { id: string; name: string; count: number }[];
  collections: { id: string; name: string; count: number }[];
  years: { min: number | null; max: number | null };
  counts: { total: number; unknown_country: number; unknown_language: number };
}

export function useFacets() {
  return useQuery({ queryKey: ['facets'], queryFn: () => api<Facets>('/api/library/facets'), staleTime: 60_000 });
}

function sameSet(a: string[] | undefined, b: string[] | undefined) {
  const x = new Set(a ?? []);
  const y = new Set(b ?? []);
  return x.size === y.size && [...x].every((v) => y.has(v));
}

export function activeShortcut(f: Filters) {
  return CATEGORY_SHORTCUTS.find((s) => {
    const sf = s.filters;
    return (
      sameSet(sf.countries, f.countries) &&
      (sf.anime ?? undefined) === (f.anime ?? undefined) &&
      (sf.animation ?? undefined) === (f.animation ?? undefined) &&
      sameSet(sf.genres, f.genres) &&
      Boolean(sf.countries || sf.anime || sf.animation || sf.genres)
    );
  });
}

/** Category shortcuts. Each one is a plain, inspectable combination of filters. */
export function ShortcutBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const current = activeShortcut(filters);
  return (
    <div className="flex items-center gap-2">
      <div className="scrollbar-none -mx-4 flex flex-1 gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Category shortcuts">
        {CATEGORY_SHORTCUTS.map((s) => {
          const on = current?.id === s.id;
          return (
            <button
              key={s.id}
              className="chip shrink-0"
              aria-pressed={on}
              onClick={() => {
                const cleared: Filters = { ...filters, countries: undefined, anime: undefined, animation: undefined, genres: undefined, page: undefined };
                onChange(on ? cleared : { ...cleared, ...s.filters });
              }}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      <Popover.Root>
        <Popover.Trigger className="icon-btn !h-9 !w-9 shrink-0" aria-label="How categories work">
          <Info className="h-4 w-4" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="end" sideOffset={6} className="anim-in z-50 w-[min(360px,calc(100vw-24px))] rounded-stub border border-line bg-surface p-4 text-[13px] shadow-pop">
            <p className="font-semibold text-ink">How categories work</p>
            <p className="mt-1 text-muted">Country, language, genre, and your tags are separate. A title can be in more than one category: a US–Korean co-production shows under both.</p>
            <dl className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
              {CATEGORY_SHORTCUTS.map((s) => (
                <div key={s.id}>
                  <dt className="font-semibold text-ink">{s.label}</dt>
                  <dd className="text-muted">{s.rule}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-muted">Unknown countries or languages stay unknown; they&apos;re never guessed. You can correct a title from its page.</p>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/** Removable chips for each active filter, plus "Clear all". */
export function ActiveFilters({ filters, facets, onChange }: { filters: Filters; facets?: Facets; onChange: (f: Filters) => void }) {
  const chips: { label: string; remove: Filters }[] = [];
  const shortcut = activeShortcut(filters);
  if (shortcut) chips.push({ label: shortcut.label, remove: { countries: undefined, anime: undefined, animation: undefined, genres: undefined } });
  else {
    filters.countries?.forEach((c) => chips.push({ label: countryName(c), remove: { countries: filters.countries!.filter((x) => x !== c) } }));
    if (filters.anime) chips.push({ label: filters.anime === 'only' ? 'Anime' : 'Not anime', remove: { anime: undefined } });
    if (filters.animation) chips.push({ label: filters.animation === 'only' ? 'Animation' : 'Live action', remove: { animation: undefined } });
    filters.genres?.forEach((g) => chips.push({ label: g.startsWith('tmdb:') ? 'Genre' : g, remove: { genres: filters.genres!.filter((x) => x !== g) } }));
  }
  filters.kinds?.forEach((k) => chips.push({ label: k === 'movie' ? 'Movies' : 'Series', remove: { kinds: filters.kinds!.filter((x) => x !== k) } }));
  filters.languages?.forEach((l) => chips.push({ label: `${languageName(l)} original`, remove: { languages: filters.languages!.filter((x) => x !== l) } }));
  filters.statuses?.forEach((s) => chips.push({ label: STATUS_LABEL[s], remove: { statuses: filters.statuses!.filter((x) => x !== s) } }));
  if (filters.ratingMin !== undefined || filters.ratingMax !== undefined) {
    const lo = filters.ratingMin ?? 0.5;
    const hi = filters.ratingMax ?? 10;
    chips.push({ label: hi === 10 ? `Rated ${lo}+` : `Rated ${lo}–${hi}`, remove: { ratingMin: undefined, ratingMax: undefined } });
  }
  if (filters.rated) chips.push({ label: filters.rated === 'rated' ? 'Rated' : 'Unrated', remove: { rated: undefined } });
  if (filters.favorite !== undefined) chips.push({ label: filters.favorite ? 'Favorites' : 'Not favorites', remove: { favorite: undefined } });
  filters.tags?.forEach((id) => chips.push({ label: `#${facets?.tags.find((t) => t.id === id)?.name ?? 'tag'}`, remove: { tags: filters.tags!.filter((x) => x !== id) } }));
  filters.collections?.forEach((id) => chips.push({ label: facets?.collections.find((c) => c.id === id)?.name ?? 'Collection', remove: { collections: filters.collections!.filter((x) => x !== id) } }));
  if (filters.yearFrom || filters.yearTo) chips.push({ label: `Released ${filters.yearFrom ?? '…'}–${filters.yearTo ?? '…'}`, remove: { yearFrom: undefined, yearTo: undefined } });
  if (filters.watchedFrom || filters.watchedTo) chips.push({ label: `Watched ${filters.watchedFrom ?? '…'} to ${filters.watchedTo ?? '…'}`, remove: { watchedFrom: undefined, watchedTo: undefined } });
  if (filters.hasNotes !== undefined) chips.push({ label: filters.hasNotes ? 'Has notes' : 'No notes', remove: { hasNotes: undefined } });

  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Active filters">
      {chips.map((c, i) => (
        <button
          key={`${c.label}-${i}`}
          className="inline-flex h-8 items-center gap-1 rounded-full bg-ink pl-3 pr-2 text-[12px] font-semibold text-paper hover:bg-ink/85"
          onClick={() => onChange({ ...filters, ...c.remove, page: undefined })}
          aria-label={`Remove filter ${c.label}`}
        >
          {c.label}
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      ))}
      <button className="ml-1 min-h-[32px] text-[12px] font-semibold text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => onChange({ q: filters.q, sort: filters.sort, dir: filters.dir })}>
        Clear all
      </button>
    </div>
  );
}

function toggle<T>(list: T[] | undefined, v: T): T[] | undefined {
  const s = new Set(list ?? []);
  if (s.has(v)) s.delete(v);
  else s.add(v);
  return s.size ? [...s] : undefined;
}

const RATING_OPTIONS = Array.from({ length: 20 }, (_, i) => (i + 1) / 2);

export function FilterDialog({ open, onOpenChange, filters, onChange, facets, resultCount }: { open: boolean; onOpenChange: (o: boolean) => void; filters: Filters; onChange: (f: Filters) => void; facets?: Facets; resultCount: number | null }) {
  const set = (patch: Filters) => onChange({ ...filters, ...patch, page: undefined });
  const [showAllCountries, setShowAllCountries] = useState(false);
  const countries = facets?.countries ?? [];
  const shownCountries = showAllCountries ? countries : countries.slice(0, 12);
  const indianLangs = (facets?.languages ?? []).filter((l) => INDIAN_LANGUAGES.some((i) => i.code === l.code));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Filter your library"
      size="lg"
      footer={
        <>
          <button className="btn-ghost" onClick={() => onChange({ q: filters.q, sort: filters.sort, dir: filters.dir })}>
            Clear all
          </button>
          <button className="btn-primary" onClick={() => onOpenChange(false)}>
            {resultCount === null ? 'Show results' : `Show ${resultCount} title${resultCount === 1 ? '' : 's'}`}
          </button>
        </>
      }
    >
      <div className="space-y-6">
        <Group label="Type">
          <Chip on={filters.kinds?.includes('movie')} onClick={() => set({ kinds: toggle(filters.kinds, 'movie') })}>Movies</Chip>
          <Chip on={filters.kinds?.includes('tv')} onClick={() => set({ kinds: toggle(filters.kinds, 'tv') })}>Series</Chip>
          <span className="mx-1 w-px self-stretch bg-line" />
          <Chip on={filters.anime === 'only'} onClick={() => set({ anime: filters.anime === 'only' ? undefined : 'only' })}>Anime</Chip>
          <Chip on={filters.anime === 'exclude'} onClick={() => set({ anime: filters.anime === 'exclude' ? undefined : 'exclude' })}>Not anime</Chip>
          <Chip on={filters.animation === 'only'} onClick={() => set({ animation: filters.animation === 'only' ? undefined : 'only' })}>Animation</Chip>
          <Chip on={filters.animation === 'exclude'} onClick={() => set({ animation: filters.animation === 'exclude' ? undefined : 'exclude' })}>Live action</Chip>
        </Group>

        <Group label="Status">
          {STATUSES.map((s) => (
            <Chip key={s} on={filters.statuses?.includes(s)} onClick={() => set({ statuses: toggle(filters.statuses, s) })}>
              {STATUS_LABEL[s]}
            </Chip>
          ))}
        </Group>

        <Group label="My rating" hint="A rating range only includes rated titles. Unrated is never counted as zero.">
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="rmin">Minimum rating</label>
            <select id="rmin" className="field !w-auto !py-2" value={filters.ratingMin ?? ''} onChange={(e) => set({ ratingMin: e.target.value ? Number(e.target.value) : undefined })}>
              <option value="">Any</option>
              {RATING_OPTIONS.map((r) => <option key={r} value={r}>{r}+</option>)}
            </select>
            <span className="text-muted">to</span>
            <label className="sr-only" htmlFor="rmax">Maximum rating</label>
            <select id="rmax" className="field !w-auto !py-2" value={filters.ratingMax ?? ''} onChange={(e) => set({ ratingMax: e.target.value ? Number(e.target.value) : undefined })}>
              <option value="">10</option>
              {RATING_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <Chip on={filters.rated === 'rated'} onClick={() => set({ rated: filters.rated === 'rated' ? undefined : 'rated' })}>Rated</Chip>
          <Chip on={filters.rated === 'unrated'} onClick={() => set({ rated: filters.rated === 'unrated' ? undefined : 'unrated' })}>Unrated</Chip>
          <Chip on={filters.favorite === true} onClick={() => set({ favorite: filters.favorite ? undefined : true })}>Favorites</Chip>
          <Chip on={filters.hasNotes === true} onClick={() => set({ hasNotes: filters.hasNotes ? undefined : true })}>Has notes</Chip>
        </Group>

        <Group label="Country or region" hint={facets?.counts.unknown_country ? `${facets.counts.unknown_country} title${facets.counts.unknown_country === 1 ? ' has' : 's have'} no country listed.` : undefined}>
          {countries.length === 0 && <p className="text-[13px] text-muted">Countries appear here as you save titles.</p>}
          {shownCountries.map((c) => (
            <Chip key={c.code} on={filters.countries?.includes(c.code)} onClick={() => set({ countries: toggle(filters.countries, c.code) })}>
              {c.name} <span className="num text-faint">{c.count}</span>
            </Chip>
          ))}
          {countries.length > 12 && (
            <button className="text-[13px] font-semibold text-accent" onClick={() => setShowAllCountries((v) => !v)}>
              {showAllCountries ? 'Fewer' : `All ${countries.length}`}
            </button>
          )}
        </Group>

        <Group label="Original language">
          {(facets?.languages ?? []).map((l) => (
            <Chip key={l.code} on={filters.languages?.includes(l.code)} onClick={() => set({ languages: toggle(filters.languages, l.code) })}>
              {l.name} <span className="num text-faint">{l.count}</span>
            </Chip>
          ))}
          {indianLangs.length > 1 && <p className="w-full text-[12px] text-faint">Indian titles span {indianLangs.map((l) => l.name).join(', ')}. Pick languages to narrow by industry.</p>}
        </Group>

        {(facets?.genres.length ?? 0) > 0 && (
          <Group label="Genre">
            {facets!.genres.map((g) => (
              <Chip key={g.name} on={filters.genres?.includes(g.name)} onClick={() => set({ genres: toggle(filters.genres, g.name) })}>
                {g.name} <span className="num text-faint">{g.count}</span>
              </Chip>
            ))}
          </Group>
        )}

        {(facets?.tags.length ?? 0) > 0 && (
          <Group label="Your tags">
            {facets!.tags.map((t) => (
              <Chip key={t.id} on={filters.tags?.includes(t.id)} onClick={() => set({ tags: toggle(filters.tags, t.id) })}>
                #{t.name} <span className="num text-faint">{t.count}</span>
              </Chip>
            ))}
          </Group>
        )}

        {(facets?.collections.length ?? 0) > 0 && (
          <Group label="Collections">
            {facets!.collections.map((c) => (
              <Chip key={c.id} on={filters.collections?.includes(c.id)} onClick={() => set({ collections: toggle(filters.collections, c.id) })}>
                {c.name} <span className="num text-faint">{c.count}</span>
              </Chip>
            ))}
          </Group>
        )}

        <div className="grid gap-6 sm:grid-cols-2">
          <Group label="Release year">
            <div className="flex items-center gap-2">
              <input aria-label="Released from year" inputMode="numeric" className="field !w-24 !py-2" placeholder={String(facets?.years.min ?? 1950)} value={filters.yearFrom ?? ''} onChange={(e) => set({ yearFrom: /^\d{4}$/.test(e.target.value) ? Number(e.target.value) : undefined })} />
              <span className="text-muted">to</span>
              <input aria-label="Released to year" inputMode="numeric" className="field !w-24 !py-2" placeholder={String(facets?.years.max ?? new Date().getFullYear())} value={filters.yearTo ?? ''} onChange={(e) => set({ yearTo: /^\d{4}$/.test(e.target.value) ? Number(e.target.value) : undefined })} />
            </div>
          </Group>
          <Group label="Watched between" hint="Uses diary dates and episode check-offs.">
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Watched from" type="date" className="field !w-auto !py-2" value={filters.watchedFrom ?? ''} onChange={(e) => set({ watchedFrom: e.target.value || undefined })} />
              <input aria-label="Watched to" type="date" className="field !w-auto !py-2" value={filters.watchedTo ?? ''} onChange={(e) => set({ watchedTo: e.target.value || undefined })} />
            </div>
          </Group>
        </div>
      </div>
    </Dialog>
  );
}

function Group({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-semibold text-muted">{label}</legend>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
      {hint && <p className="mt-1.5 text-[12px] text-faint">{hint}</p>}
    </fieldset>
  );
}

function Chip({ on, onClick, children }: { on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={cx('chip')} aria-pressed={Boolean(on)} onClick={onClick}>
      {children}
    </button>
  );
}
