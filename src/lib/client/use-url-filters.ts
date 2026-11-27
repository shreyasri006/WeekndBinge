'use client';
import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { filtersToSearchParams, parseFilters } from '@/lib/filters';
import type { Filters } from '@/components/library/filters';

/** Library filters live in the URL so views are linkable and the back button works. */
export function useUrlFilters(): [Filters, (f: Filters) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const filters = useMemo(() => {
    const p = parseFilters(params);
    const explicit: Filters = { ...p };
    if (!params.get('sort')) delete explicit.sort;
    if (!params.get('dir')) delete explicit.dir;
    delete explicit.page;
    delete explicit.pageSize;
    return explicit;
  }, [params]);
  const set = useCallback(
    (f: Filters) => {
      const sp = filtersToSearchParams({ ...f, page: undefined, pageSize: undefined });
      router.replace(`${path}${sp.size ? `?${sp}` : ''}`, { scroll: false });
    },
    [router, path],
  );
  return [filters, set];
}
