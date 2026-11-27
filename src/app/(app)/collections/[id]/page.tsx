'use client';

import { Suspense, use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Pencil, Trash2, Search } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useCollections } from '@/lib/client/hooks';
import { LibraryView } from '@/components/library/library-view';
import { useUrlFilters } from '@/lib/client/use-url-filters';
import { Dialog, EmptyState } from '@/components/ui';

export default function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense>
      <CollectionInner id={id} />
    </Suspense>
  );
}

function CollectionInner({ id }: { id: string }) {
  const cols = useCollections();
  const qc = useQueryClient();
  const router = useRouter();
  const [filters, setFilters] = useUrlFilters();
  const [editOpen, setEditOpen] = useState(false);
  const c = cols.data?.collections.find((x) => x.id === id);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  if (cols.isSuccess && !c) {
    return <EmptyState title="Collection not found" body="It may have been deleted." action={<Link href="/collections" className="btn-quiet">All collections</Link>} />;
  }

  return (
    <div>
      <Link href="/collections" className="inline-flex min-h-[40px] items-center gap-1.5 text-[13px] font-semibold text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Collections
      </Link>
      <div className="mb-5 mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[30px] font-medium tracking-[-0.015em] sm:text-[38px]">{c?.name ?? ' '}</h1>
          {c?.description && <p className="text-[14px] text-muted">{c.description}</p>}
        </div>
        <div className="flex gap-2">
          <button
            className="btn-quiet"
            onClick={() => {
              setName(c?.name ?? '');
              setDesc(c?.description ?? '');
              setEditOpen(true);
            }}
          >
            <Pencil className="h-4 w-4" aria-hidden /> Edit
          </button>
          <button
            className="btn-ghost hover:!text-danger"
            onClick={async () => {
              if (!window.confirm(`Delete “${c?.name}”? The titles stay in your library.`)) return;
              await api(`/api/collections/${id}`, { method: 'DELETE' });
              void qc.invalidateQueries({ queryKey: ['collections'] });
              void qc.invalidateQueries({ queryKey: ['facets'] });
              toast.success('Collection deleted');
              router.push('/collections');
            }}
            aria-label="Delete collection"
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
      <LibraryView
        filters={filters}
        onFiltersChange={setFilters}
        fixed={{ collections: [id] }}
        showSavedViews={false}
        emptyAction={
          <EmptyState
            title="Nothing on this shelf yet"
            body="Open any title and use “Add to collection”, or select several in your library and add them in one go."
            action={
              <Link href="/library" className="btn-quiet">
                <Search className="h-4 w-4" aria-hidden /> Go to library
              </Link>
            }
          />
        }
      />
      <Dialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit collection"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={!name.trim()}
              onClick={async () => {
                try {
                  await api(`/api/collections/${id}`, { method: 'PATCH', body: { name: name.trim(), description: desc.trim() } });
                  void qc.invalidateQueries({ queryKey: ['collections'] });
                  setEditOpen(false);
                  toast.success('Collection saved');
                } catch (err) {
                  toast.error((err as Error).message);
                }
              }}
            >
              Save
            </button>
          </>
        }
      >
        <label className="label" htmlFor="ec-name">
          Name
        </label>
        <input id="ec-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <label className="label mt-4" htmlFor="ec-desc">
          Description
        </label>
        <input id="ec-desc" className="field" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} />
      </Dialog>
    </div>
  );
}
