'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Link2, Loader2 } from 'lucide-react';
import { api, ApiError } from '@/lib/client/api';
import { Dialog, Poster } from '../ui';
import type { AnnotatedResult } from '@/server/search';

/** Link a manual entry to a catalog title. Notes, ratings, and diary move with it. */
export function ManualLink({ entryId, title, kind }: { entryId: string; title: string; kind: 'movie' | 'tv' }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(title);
  const [results, setResults] = useState<AnnotatedResult[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open || !q.trim()) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<{ results: AnnotatedResult[] }>(`/api/search?q=${encodeURIComponent(q)}&type=${kind}`, { signal: ctrl.signal })
        .then((r) => setResults(r.results.filter((x) => x.result.kind === 'title')))
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open, kind]);

  async function link(key: string, discardUnmatched = false) {
    setBusy(key);
    try {
      const r = await api<{ remapped: number; discarded: number }>(`/api/library/${entryId}/link`, { method: 'POST', body: { titleKey: key, discardUnmatched } });
      toast.success('Linked to the catalog', { description: r.remapped ? `${r.remapped} watched episodes carried over.` : 'Your notes, rating, and diary came along.' });
      router.replace(`/title/${key}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && (err.details as { unmatched?: number })?.unmatched) {
        if (window.confirm(`${err.message} Link anyway and drop those episode check-offs? Notes and diary are kept.`)) await link(key, true);
      } else toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <button className="btn-quiet" onClick={() => setOpen(true)}>
        <Link2 className="h-4 w-4" aria-hidden /> Link to a catalog title
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="Link to a catalog title" description="Your rating, notes, tags, collections, and diary move over. Watched episodes carry over where season and episode numbers match.">
        <label className="label" htmlFor="link-q">
          Search
        </label>
        <input id="link-q" className="field" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="mt-3 divide-y divide-line">
          {results.map((r) => {
            const t = r.result as Extract<AnnotatedResult['result'], { kind: 'title' }>;
            return (
              <li key={r.key} className="flex items-center gap-3 py-2">
                <div className="w-10 shrink-0">
                  <Poster path={t.posterPath} title={t.title} sizes="40px" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">{t.title}</p>
                  <p className="num text-[12px] text-muted">
                    {t.year ?? '?'} · {t.originCountries.join(', ') || 'country unknown'}
                  </p>
                </div>
                <button className="btn-quiet !min-h-[36px] !px-3 !text-[13px]" disabled={Boolean(busy) || Boolean(r.library)} onClick={() => link(r.key)}>
                  {busy === r.key ? <Loader2 className="h-4 w-4 animate-spin" /> : r.library ? 'Already saved' : 'Link'}
                </button>
              </li>
            );
          })}
        </ul>
      </Dialog>
    </>
  );
}
