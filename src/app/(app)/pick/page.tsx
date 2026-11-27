'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Shuffle, Loader2, RotateCcw } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useCollections } from '@/lib/client/hooks';
import { useFacets } from '@/components/library/filters';
import { EmptyState, ErrorNote, Poster, Stamp, cx, kindLabel } from '@/components/ui';

interface PickResult {
  pick: { entryId: string; key: string; title: string; year: number | null; kind: 'movie' | 'tv'; posterPath: string | null; runtime: number | null; episodeRuntime: number | null; genres: string[] } | null;
  reasons: string[];
  considered: number;
}

const TIMES = [
  { label: 'Any length', v: undefined },
  { label: '30 min', v: 30 },
  { label: '1 hour', v: 60 },
  { label: '2 hours', v: 120 },
  { label: '3 hours', v: 180 },
];

export default function PickPage() {
  const facets = useFacets();
  const cols = useCollections();
  const [kind, setKind] = useState<'movie' | 'tv' | undefined>();
  const [maxMinutes, setMaxMinutes] = useState<number | undefined>();
  const [genre, setGenre] = useState('');
  const [country, setCountry] = useState('');
  const [language, setLanguage] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [includeRewatches, setIncludeRewatches] = useState(false);
  const [result, setResult] = useState<PickResult | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(again = false) {
    setBusy(true);
    setError(null);
    try {
      const exclude = again && result?.pick ? [...seen, result.pick.entryId].slice(-40) : [];
      const r = await api<PickResult>('/api/pick', {
        method: 'POST',
        body: { kind, maxMinutes, genre: genre || undefined, country: country || undefined, language: language || undefined, collectionId: collectionId || undefined, includeRewatches, exclude },
      });
      setSeen(exclude);
      setResult(r);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[880px]">
      <h1 className="font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">Pick something for me</h1>
      <p className="text-[14px] text-muted">From your own watchlist. Completed and dropped titles stay out unless you ask for rewatches.</p>

      <div className="mt-6 grid gap-5 rounded-[14px] border border-line bg-surface p-4 sm:p-5">
        <fieldset>
          <legend className="label">What kind</legend>
          <div className="flex flex-wrap gap-1.5">
            {[
              { l: 'Either', v: undefined },
              { l: 'A movie', v: 'movie' as const },
              { l: 'A series', v: 'tv' as const },
            ].map((o) => (
              <button key={o.l} className="chip" aria-pressed={kind === o.v} onClick={() => setKind(o.v)}>
                {o.l}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">Time you have {kind === 'tv' ? '(per episode)' : ''}</legend>
          <div className="flex flex-wrap gap-1.5">
            {TIMES.map((o) => (
              <button key={o.label} className="chip" aria-pressed={maxMinutes === o.v} onClick={() => setMaxMinutes(o.v)}>
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="Genre" value={genre} onChange={setGenre} options={(facets.data?.genres ?? []).map((g) => ({ v: g.name, l: g.name }))} />
          <Select label="Country" value={country} onChange={setCountry} options={(facets.data?.countries ?? []).map((c) => ({ v: c.code, l: c.name }))} />
          <Select label="Language" value={language} onChange={setLanguage} options={(facets.data?.languages ?? []).map((c) => ({ v: c.code, l: c.name }))} />
          <Select label="Collection" value={collectionId} onChange={setCollectionId} options={(cols.data?.collections ?? []).map((c) => ({ v: c.id, l: c.name }))} />
        </div>
        <label className="flex min-h-[40px] items-center gap-2 text-[14px]">
          <input type="checkbox" checked={includeRewatches} onChange={(e) => setIncludeRewatches(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" />
          Include rewatches of titles I&apos;ve completed
        </label>
        <button className="btn-primary" onClick={() => pick(false)} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Shuffle className="h-4 w-4" aria-hidden />} Pick for me
        </button>
      </div>

      {error && <ErrorNote className="mt-4" message={error} />}

      <div aria-live="polite">
        {result && !result.pick && (
          <EmptyState title="Nothing fits those filters" body="Loosen a filter, or save a few more titles to Plan to watch." action={<Link className="btn-quiet" href="/search">Find titles</Link>} />
        )}
        {result?.pick && (
          <div className="anim-in mt-6 overflow-hidden rounded-[14px] border border-line bg-surface">
            <div className="grid grid-cols-[120px_1fr] gap-5 p-5 sm:grid-cols-[160px_1fr]">
              <Link href={`/title/${result.pick.key}`} className="relative">
                <Poster path={result.pick.posterPath} title={result.pick.title} year={result.pick.year} sizes="160px" />
                <Stamp label="Pick" animate className="absolute -right-3 -top-3" />
              </Link>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-muted">Tonight&apos;s pick</p>
                <Link href={`/title/${result.pick.key}`} className="mt-1 block font-display text-[26px] font-medium leading-tight hover:text-accent">
                  {result.pick.title}
                </Link>
                <p className="num mt-1 text-[14px] text-muted">
                  {[result.pick.year, kindLabel(result.pick.kind), result.pick.kind === 'movie' && result.pick.runtime ? `${result.pick.runtime} min` : result.pick.episodeRuntime ? `~${result.pick.episodeRuntime} min episodes` : null].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-4 text-[13px] font-semibold">Why this one</p>
                <ul className="mt-1 space-y-1 text-[14px] text-muted">
                  {result.reasons.map((r) => (
                    <li key={r} className="flex gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
                      {r}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[12px] text-faint">Chosen from {result.considered} matching title{result.considered === 1 ? '' : 's'}.</p>
              </div>
            </div>
            <div className="perf" />
            <div className="flex flex-wrap gap-2 p-4">
              <Link href={`/title/${result.pick.key}`} className="btn-primary">
                Open it
              </Link>
              <button className={cx('btn-quiet')} onClick={() => pick(true)} disabled={busy}>
                <RotateCcw className="h-4 w-4" aria-hidden /> Pick another
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string }[] }) {
  const id = `pick-${label.toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <select id={id} className="field !py-2" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Any</option>
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </div>
  );
}
