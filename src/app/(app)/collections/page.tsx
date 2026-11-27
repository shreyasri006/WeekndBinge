'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, FolderHeart } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useCollections } from '@/lib/client/hooks';
import { Dialog, EmptyState, ErrorNote, Poster } from '@/components/ui';

const IDEAS = ['All-time favorites', 'Weekend movies', 'Kdramas worth rewatching', 'Watch with friends', 'Comfort shows'];

export default function CollectionsPage() {
  const q = useCollections();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  async function create(n = name) {
    try {
      await api('/api/collections', { method: 'POST', body: { name: n.trim(), description: description.trim() } });
      void qc.invalidateQueries({ queryKey: ['collections'] });
      void qc.invalidateQueries({ queryKey: ['facets'] });
      toast.success(`Created “${n.trim()}”`);
      setOpen(false);
      setName('');
      setDescription('');
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const list = q.data?.collections ?? [];
  const unused = IDEAS.filter((i) => !list.some((c) => c.name.toLowerCase() === i.toLowerCase()));

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">Collections</h1>
          <p className="text-[14px] text-muted">Shelves you arrange yourself. A title can sit on as many as you like.</p>
        </div>
        <button className="btn-primary" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden /> New collection
        </button>
      </div>
      {q.isError && <ErrorNote message={(q.error as Error).message} onRetry={() => q.refetch()} />}
      {q.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="skeleton h-48 rounded-stub" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={<FolderHeart className="h-8 w-8" />}
          title="No collections yet"
          body="Group titles however you think about them: a mood, a person, an occasion."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {IDEAS.slice(0, 3).map((i) => (
                <button key={i} className="chip" onClick={() => create(i)}>
                  + {i}
                </button>
              ))}
            </div>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((c) => (
            <li key={c.id}>
              <Link href={`/collections/${c.id}`} className="group block overflow-hidden rounded-stub border border-line bg-surface hover:shadow-lift">
                <div className="flex h-36 items-end gap-1.5 bg-sunken px-4 pt-4">
                  {c.titles.length === 0 ? (
                    <p className="mb-6 text-[13px] text-muted">Empty for now</p>
                  ) : (
                    c.titles.map((t, i) => (
                      <div key={`${t}-${i}`} className="w-[64px] translate-y-3 transition-transform duration-200 group-hover:translate-y-1" style={{ transitionDelay: `${i * 30}ms` }}>
                        <Poster path={c.posters[i]} title={t} sizes="64px" />
                      </div>
                    ))
                  )}
                </div>
                <div className="perf" />
                <div className="px-4 py-3">
                  <p className="font-display text-[19px] font-medium group-hover:text-accent">{c.name}</p>
                  <p className="num text-[13px] text-muted">
                    {c.count} title{c.count === 1 ? '' : 's'}
                    {c.description ? ` · ${c.description}` : ''}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="New collection"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn-primary" disabled={!name.trim()} onClick={() => create()}>
              Create collection
            </button>
          </>
        }
      >
        <label className="label" htmlFor="col-name">
          Name
        </label>
        <input id="col-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
        {unused.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {unused.map((i) => (
              <button key={i} className="chip !min-h-[32px] !text-[12px]" onClick={() => setName(i)}>
                {i}
              </button>
            ))}
          </div>
        )}
        <label className="label mt-4" htmlFor="col-desc">
          Description (optional)
        </label>
        <input id="col-desc" className="field" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
      </Dialog>
    </div>
  );
}
