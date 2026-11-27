'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import { api } from '@/lib/client/api';
import { STATUSES, STATUS_LABEL, type WatchStatus } from '@/lib/config';
import { languageName } from '@/lib/classification';
import { ErrorNote } from '@/components/ui';

const COMMON_LANGS = ['en', 'ko', 'ja', 'hi', 'ta', 'te', 'ml', 'kn', 'bn', 'zh', 'cn', 'th', 'es', 'fr', 'de', 'it', 'pt', 'tr', 'id', 'tl'];

export default function AddPage() {
  return (
    <Suspense>
      <AddInner />
    </Suspense>
  );
}

function AddInner() {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const [kind, setKind] = useState<'movie' | 'tv'>('movie');
  const [title, setTitle] = useState(params.get('title') ?? '');
  const [originalTitle, setOriginalTitle] = useState('');
  const [year, setYear] = useState(params.get('year') ?? '');
  const [lang, setLang] = useState('');
  const [countries, setCountries] = useState('');
  const [runtime, setRuntime] = useState('');
  const [seasons, setSeasons] = useState<{ number: number; episodes: number }[]>([{ number: 1, episodes: 10 }]);
  const [anime, setAnime] = useState(false);
  const [overview, setOverview] = useState('');
  const [status, setStatus] = useState<WatchStatus>('plan_to_watch');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ key: string }>('/api/manual-titles', {
        method: 'POST',
        body: {
          kind,
          title: title.trim(),
          originalTitle: originalTitle.trim() || undefined,
          year: /^\d{4}$/.test(year) ? Number(year) : null,
          originalLanguage: lang || null,
          countries: countries.split(/[,\s]+/).map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)),
          runtime: kind === 'movie' && Number(runtime) > 0 ? Number(runtime) : null,
          seasons: kind === 'tv' ? seasons.filter((s) => s.episodes >= 0) : undefined,
          overview: overview.trim() || undefined,
          isAnime: anime,
          isAnimation: anime,
          status,
        },
      });
      void qc.invalidateQueries({ queryKey: ['library'] });
      void qc.invalidateQueries({ queryKey: ['home'] });
      toast.success(`Added “${title.trim()}”`);
      router.push(`/title/${r.key}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[640px]">
      <h1 className="font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">Add a title manually</h1>
      <p className="text-[14px] text-muted">For anything the catalog doesn&apos;t have. It stays private to you, and you can link it to a catalog entry later without losing notes or history.</p>
      <form onSubmit={submit} className="mt-6 space-y-5">
        <fieldset>
          <legend className="label">Type</legend>
          <div className="flex gap-1.5">
            <button type="button" className="chip" aria-pressed={kind === 'movie'} onClick={() => setKind('movie')}>
              Movie
            </button>
            <button type="button" className="chip" aria-pressed={kind === 'tv'} onClick={() => setKind('tv')}>
              Series
            </button>
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="m-title">
            Title *
          </label>
          <input id="m-title" className="field" required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="m-orig">
              Original title
            </label>
            <input id="m-orig" className="field" value={originalTitle} onChange={(e) => setOriginalTitle(e.target.value)} maxLength={300} />
          </div>
          <div>
            <label className="label" htmlFor="m-year">
              Year
            </label>
            <input id="m-year" className="field" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} placeholder="Unknown" maxLength={4} />
          </div>
          <div>
            <label className="label" htmlFor="m-lang">
              Original language
            </label>
            <select id="m-lang" className="field" value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="">Unknown</option>
              {COMMON_LANGS.map((l) => (
                <option key={l} value={l}>
                  {languageName(l)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="m-countries">
              Countries
            </label>
            <input id="m-countries" className="field" value={countries} onChange={(e) => setCountries(e.target.value)} placeholder="e.g. KR, IN (blank = unknown)" />
          </div>
        </div>
        {kind === 'movie' ? (
          <div className="sm:w-1/2">
            <label className="label" htmlFor="m-runtime">
              Runtime (minutes)
            </label>
            <input id="m-runtime" className="field" inputMode="numeric" value={runtime} onChange={(e) => setRuntime(e.target.value)} />
          </div>
        ) : (
          <fieldset>
            <legend className="label">Seasons and episodes</legend>
            <ul className="space-y-2">
              {seasons.map((s, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-20 text-[14px]">{s.number === 0 ? 'Specials' : `Season ${s.number}`}</span>
                  <input
                    aria-label={`Episodes in season ${s.number}`}
                    className="field !w-24 !py-2"
                    inputMode="numeric"
                    value={s.episodes}
                    onChange={(e) => setSeasons((prev) => prev.map((x, j) => (j === i ? { ...x, episodes: Math.max(0, Math.min(2000, Number(e.target.value) || 0)) } : x)))}
                  />
                  <span className="text-[13px] text-muted">episodes</span>
                  {seasons.length > 1 && (
                    <button type="button" className="icon-btn !h-9 !w-9" aria-label={`Remove season ${s.number}`} onClick={() => setSeasons((prev) => prev.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" className="btn-ghost mt-1 -ml-4" onClick={() => setSeasons((prev) => [...prev, { number: Math.max(0, ...prev.map((p) => p.number)) + 1, episodes: 10 }])}>
              <Plus className="h-4 w-4" aria-hidden /> Add season
            </button>
          </fieldset>
        )}
        <label className="flex min-h-[40px] items-center gap-2 text-[14px]">
          <input type="checkbox" checked={anime} onChange={(e) => setAnime(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" /> This is anime
        </label>
        <div>
          <label className="label" htmlFor="m-overview">
            Synopsis
          </label>
          <textarea id="m-overview" className="field" rows={3} value={overview} onChange={(e) => setOverview(e.target.value)} maxLength={4000} />
        </div>
        <div>
          <label className="label" htmlFor="m-status">
            Save as
          </label>
          <select id="m-status" className="field sm:w-1/2" value={status} onChange={(e) => setStatus(e.target.value as WatchStatus)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        {error && <ErrorNote message={error} />}
        <button className="btn-primary" disabled={busy || !title.trim()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Add to library
        </button>
      </form>
    </div>
  );
}
