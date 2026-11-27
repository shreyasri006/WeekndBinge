'use client';

import { Suspense } from 'react';
import { LibraryView } from '@/components/library/library-view';
import { useUrlFilters } from '@/lib/client/use-url-filters';

export default function LibraryPage() {
  return (
    <Suspense>
      <LibraryInner />
    </Suspense>
  );
}

function LibraryInner() {
  const [filters, setFilters] = useUrlFilters();
  return (
    <div>
      <h1 className="mb-4 font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">Library</h1>
      <LibraryView filters={filters} onFiltersChange={setFilters} />
    </div>
  );
}
