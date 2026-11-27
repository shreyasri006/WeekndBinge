'use client';

import { useCallback } from 'react';
import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from './api';
import { useSession } from '@/components/providers';
import type { WatchStatus } from '@/lib/config';
import { STATUS_LABEL } from '@/lib/config';
import { formatRating } from '@/lib/rating';
import type { getTitleDetail } from '@/server/titles';
import type { LibraryItem } from '@/server/library';

export type TitleDetail = Awaited<ReturnType<typeof getTitleDetail>> & { stale: boolean; refreshError: string | null };
export type Entry = NonNullable<TitleDetail['entry']>;

export function useTitle(key: string) {
  return useQuery({
    queryKey: ['title', key],
    queryFn: () => api<TitleDetail>(`/api/titles/${encodeURIComponent(key)}`),
  });
}

export interface LibraryPage {
  items: LibraryItem[];
  total: number;
  page: number;
  pageSize: number;
}

export function useInvalidateLibrary() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['library'] });
    void qc.invalidateQueries({ queryKey: ['home'] });
    void qc.invalidateQueries({ queryKey: ['facets'] });
    void qc.invalidateQueries({ queryKey: ['collections'] });
  }, [qc]);
}

type EntryPatch = Partial<{
  status: WatchStatus;
  rating: number | null;
  favorite: boolean;
  startedOn: string | null;
  completedOn: string | null;
  includeSpecials: boolean;
  overrideIsAnime: boolean | null;
  overrideCountries: string[] | null;
}>;

function describePatch(p: EntryPatch): string {
  if (p.rating !== undefined) return p.rating === null ? 'Rating removed' : `Rated ${formatRating(p.rating)}`;
  if (p.status) return STATUS_LABEL[p.status];
  if (p.favorite !== undefined) return p.favorite ? 'Added to favorites' : 'Removed from favorites';
  return 'Update';
}

/**
 * Optimistic entry updates. The title page and any cached library lists update immediately;
 * if the server rejects the change, both roll back. Offline changes are queued.
 */
export function useEntryPatch() {
  const qc = useQueryClient();
  const { write } = useSession();
  const invalidate = useInvalidateLibrary();

  return useCallback(
    async (entryId: string, titleKey: string | null, patch: EntryPatch, opts: { toastMessage?: string | false } = {}) => {
      const snapshots: [QueryKey, unknown][] = [];
      if (titleKey) {
        const key = ['title', titleKey];
        const prev = qc.getQueryData<TitleDetail>(key);
        if (prev?.entry) {
          snapshots.push([key, prev]);
          const nextEntry = { ...prev.entry, ...patch, ...(patch.rating !== undefined ? { ratedAt: new Date().toISOString() } : {}) };
          qc.setQueryData<TitleDetail>(key, { ...prev, entry: nextEntry as Entry });
        }
      }
      const applyItem = (it: LibraryItem) =>
        it.entryId === entryId
          ? { ...it, ...(patch.status ? { status: patch.status } : {}), ...(patch.rating !== undefined ? { rating: patch.rating } : {}), ...(patch.favorite !== undefined ? { favorite: patch.favorite } : {}) }
          : it;
      for (const [key, data] of qc.getQueriesData<{ pages: LibraryPage[]; pageParams: unknown[] }>({ queryKey: ['library'] })) {
        if (!data?.pages) continue;
        snapshots.push([key, data]);
        qc.setQueryData(key, { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map(applyItem) })) });
      }
      const rollback = () => snapshots.forEach(([k, d]) => qc.setQueryData(k, d));
      const result = await write({
        url: `/api/library/${entryId}`,
        method: 'PATCH',
        body: patch,
        label: describePatch(patch),
        coalesceKey: `entry:${entryId}:${Object.keys(patch).sort().join(',')}`,
        onRollback: rollback,
      });
      if (result.ok && !result.queued) {
        if (opts.toastMessage !== false) toast.success(opts.toastMessage ?? describePatch(patch));
        if (titleKey) void qc.invalidateQueries({ queryKey: ['title', titleKey] });
        invalidate();
      }
      return result;
    },
    [qc, write, invalidate],
  );
}

export function useSaveTitle() {
  const qc = useQueryClient();
  const { write } = useSession();
  const invalidate = useInvalidateLibrary();
  return useCallback(
    async (titleKey: string, status?: WatchStatus) => {
      const result = await write({ url: '/api/library', method: 'POST', body: { titleKey, status }, label: 'Save title', coalesceKey: `save:${titleKey}` });
      if (result.ok) {
        void qc.invalidateQueries({ queryKey: ['title', titleKey] });
        void qc.invalidateQueries({ queryKey: ['search'] });
        invalidate();
      }
      return result as { ok: boolean; queued: boolean; data?: { entry: Entry; created: boolean } };
    },
    [qc, write, invalidate],
  );
}

export function useCollections() {
  return useQuery({
    queryKey: ['collections'],
    queryFn: () => api<{ collections: { id: string; name: string; description: string; count: number; posters: (string | null)[]; titles: string[]; keys: string[] }[] }>('/api/collections'),
  });
}

export function useTags() {
  return useQuery({ queryKey: ['tags'], queryFn: () => api<{ tags: { id: string; name: string; count: number }[] }>('/api/tags') });
}
