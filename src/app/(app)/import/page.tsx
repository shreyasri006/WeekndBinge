'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Papa from 'papaparse';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileJson, FileSpreadsheet, Loader2, Check, AlertTriangle, HelpCircle, X } from 'lucide-react';
import { api } from '@/lib/client/api';
import { ErrorNote, Poster, cx } from '@/components/ui';
import { TARGET_FIELDS, findDuplicateRows, guessMapping, guessScale, normalizeRow, type Mapping, type NormalizedRow } from '@/lib/csv-mapping';
import type { CsvMatch, ImportRowResult } from '@/server/portability';
import { STATUS_LABEL } from '@/lib/config';
import { formatRating } from '@/lib/rating';

type Step = 'choose' | 'map' | 'match' | 'done';

export default function ImportPage() {
  const [mode, setMode] = useState<'csv' | 'json' | null>(null);
  return (
    <div className="mx-auto max-w-[920px]">
      <h1 className="font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">Import</h1>
      <p className="text-[14px] text-muted">Bring your history with you. Nothing is changed until you confirm, and running an import twice won&apos;t create duplicates.</p>
      {!mode && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button className="card flex flex-col items-start gap-2 p-5 text-left hover:shadow-lift" onClick={() => setMode('csv')}>
            <FileSpreadsheet className="h-6 w-6 text-accent" aria-hidden />
            <span className="font-display text-[19px] font-medium">A CSV file</span>
            <span className="text-[14px] text-muted">From Letterboxd, IMDb, MyDramaList, a spreadsheet, or anything with a title column. You&apos;ll map columns and confirm matches.</span>
          </button>
          <button className="card flex flex-col items-start gap-2 p-5 text-left hover:shadow-lift" onClick={() => setMode('json')}>
            <FileJson className="h-6 w-6 text-accent" aria-hidden />
            <span className="font-display text-[19px] font-medium">A WeekndBinge JSON export</span>
            <span className="text-[14px] text-muted">Restore a full backup: notes, diary, episode progress, collections, and tags.</span>
          </button>
        </div>
      )}
      {mode === 'csv' && <CsvImport onCancel={() => setMode(null)} />}
      {mode === 'json' && <JsonImport onCancel={() => setMode(null)} />}
    </div>
  );
}

// ───────────────────────── JSON restore ─────────────────────────

function JsonImport({ onCancel }: { onCancel: () => void }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<{ name: string; data: { format?: string; version?: number; entries?: unknown[]; tags?: string[]; collections?: { name: string; description?: string }[]; savedViews?: { name: string; filters: Record<string, unknown> }[]; favoritePeople?: { provider: string; externalId: string; name: string }[]; profile?: { preferences?: Record<string, unknown> } } } | null>(null);
  const [mergeMode, setMergeMode] = useState<'merge' | 'overwrite'>('merge');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<ImportRowResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(f: File) {
    setError(null);
    try {
      const data = JSON.parse(await f.text());
      if (data.format !== 'stub-library' || !Array.isArray(data.entries)) throw new Error('This is not a WeekndBinge library export.');
      setFile({ name: f.name, data });
    } catch (err) {
      setError((err as Error).message || 'Could not read that file.');
    }
  }

  async function run() {
    if (!file) return;
    const entries = file.data.entries ?? [];
    const importId = crypto.randomUUID();
    const all: ImportRowResult[] = [];
    setProgress({ done: 0, total: entries.length });
    try {
      const CHUNK = 20;
      for (let i = 0; i < Math.max(entries.length, 1); i += CHUNK) {
        const chunk = entries.slice(i, i + CHUNK);
        const body = {
          importId,
          mode: mergeMode,
          entries: chunk,
          meta: i === 0 ? { tags: file.data.tags, collections: file.data.collections, savedViews: file.data.savedViews, favoritePeople: file.data.favoritePeople, preferences: file.data.profile?.preferences } : undefined,
        };
        const r = await api<{ results: ImportRowResult[] }>(`/api/import/json?offset=${i}`, { method: 'POST', body });
        all.push(...r.results);
        setProgress({ done: Math.min(entries.length, i + CHUNK), total: entries.length });
      }
      setResults(all);
      void qc.invalidateQueries();
    } catch (err) {
      setError(`${(err as Error).message} Imported ${all.length} so far; running it again is safe.`);
      setResults(all);
    } finally {
      setProgress(null);
    }
  }

  if (results) return <ImportReport results={results.map((r) => ({ title: r.title, outcome: r.outcome, message: r.message ?? (r.keptExistingNotes ? 'Kept your existing notes' : r.unmatchedEpisodes ? `${r.unmatchedEpisodes} episodes had no match` : undefined) }))} error={error} />;

  return (
    <div className="mt-6 space-y-4">
      <FilePicker accept="application/json,.json" onFile={onFile} label="Choose a .json export" />
      {error && <ErrorNote message={error} />}
      {file && (
        <div className="card p-4">
          <p className="font-semibold">{file.name}</p>
          <p className="text-[14px] text-muted">{file.data.entries?.length ?? 0} titles · export version {file.data.version}</p>
          <fieldset className="mt-4">
            <legend className="label">If a title is already in your library</legend>
            <label className="flex min-h-[40px] items-start gap-2 text-[14px]">
              <input type="radio" name="jm" checked={mergeMode === 'merge'} onChange={() => setMergeMode('merge')} className="mt-1 accent-[rgb(var(--accent))]" />
              <span>
                <strong>Merge</strong> (recommended). Keep what you have; fill in blanks and add diary entries, progress, tags, and collections. Your existing notes are never replaced.
              </span>
            </label>
            <label className="flex min-h-[40px] items-start gap-2 text-[14px]">
              <input type="radio" name="jm" checked={mergeMode === 'overwrite'} onChange={() => setMergeMode('overwrite')} className="mt-1 accent-[rgb(var(--accent))]" />
              <span>
                <strong>Overwrite</strong>. Replace status, rating, notes, and review with the file&apos;s version.
              </span>
            </label>
          </fieldset>
          <div className="mt-4 flex gap-2">
            <button className="btn-primary" onClick={run} disabled={Boolean(progress)}>
              {progress ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {progress.done}/{progress.total}
                </>
              ) : (
                `Import ${file.data.entries?.length ?? 0} titles`
              )}
            </button>
            <button className="btn-ghost" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── CSV wizard ─────────────────────────

interface RowState extends NormalizedRow {
  match?: CsvMatch;
  chosen: string | null; // title key, or 'skip'
  duplicateInFile: boolean;
}

function CsvImport({ onCancel }: { onCancel: () => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('choose');
  const [headers, setHeaders] = useState<string[]>([]);
  const [raw, setRaw] = useState<Record<string, string>[]>([]);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<Mapping>({});
  const [scale, setScale] = useState<5 | 10 | 100>(10);
  const [rows, setRows] = useState<RowState[]>([]);
  const [progress, setProgress] = useState<{ label: string; done: number; total: number } | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'fill' | 'overwrite'>('skip');
  const [report, setReport] = useState<{ title: string; outcome: string; message?: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'uncertain' | 'unmatched'>('all');

  function onFile(f: File) {
    setError(null);
    Papa.parse<Record<string, string>>(f, {
      header: true,
      skipEmptyLines: 'greedy',
      complete: (res) => {
        if (!res.meta.fields?.length) {
          setError('No header row found. The first row should name the columns.');
          return;
        }
        if (res.data.length > 5000) {
          setError('That file has more than 5,000 rows. Split it into smaller files.');
          return;
        }
        const m = guessMapping(res.meta.fields);
        setHeaders(res.meta.fields);
        setRaw(res.data);
        setFileName(f.name);
        setMapping(m);
        setScale(m.rating ? guessScale(res.data.map((r) => r[m.rating!])) : 10);
        setStep('map');
      },
      error: (e) => setError(e.message),
    });
  }

  const preview = useMemo(() => raw.slice(0, 5).map((r, i) => normalizeRow(r, i, mapping, scale)), [raw, mapping, scale]);

  async function startMatching() {
    const normalized = raw.map((r, i) => normalizeRow(r, i, mapping, scale));
    const dups = findDuplicateRows(normalized);
    const state: RowState[] = normalized.map((r) => ({ ...r, chosen: null, duplicateInFile: dups.has(r.index) }));
    setRows(state);
    setStep('match');
    const toMatch = state.filter((r) => !r.duplicateInFile && (r.title || r.tmdbId));
    setProgress({ label: 'Matching titles', done: 0, total: toMatch.length });
    try {
      for (let i = 0; i < toMatch.length; i += 10) {
        const chunk = toMatch.slice(i, i + 10);
        const r = await api<{ matches: CsvMatch[] }>('/api/import/csv/match', {
          method: 'POST',
          body: { rows: chunk.map((c) => ({ index: c.index, title: c.title, year: c.year, kind: c.kind, tmdbId: c.tmdbId })) },
        });
        setRows((prev) => {
          const next = [...prev];
          for (const m of r.matches) next[m.index] = { ...next[m.index], match: m, chosen: m.chosen };
          return next;
        });
        setProgress({ label: 'Matching titles', done: Math.min(toMatch.length, i + 10), total: toMatch.length });
      }
    } catch (err) {
      setError(`${(err as Error).message} You can still import the rows matched so far.`);
    } finally {
      setProgress(null);
    }
  }

  async function commit() {
    const ready = rows.filter((r) => r.chosen && r.chosen !== 'skip' && !r.duplicateInFile);
    const out: { title: string; outcome: string; message?: string }[] = [];
    rows.filter((r) => r.duplicateInFile).forEach((r) => out.push({ title: r.title, outcome: 'duplicate_in_file', message: 'Same title appears earlier in the file' }));
    rows.filter((r) => !r.duplicateInFile && (!r.chosen || r.chosen === 'skip')).forEach((r) => out.push({ title: r.title || `Row ${r.index + 2}`, outcome: r.chosen === 'skip' ? 'skipped' : 'unmatched', message: r.match?.message ?? r.problems[0] }));
    setProgress({ label: 'Importing', done: 0, total: ready.length });
    try {
      for (let i = 0; i < ready.length; i += 20) {
        const chunk = ready.slice(i, i + 20);
        const r = await api<{ results: { index: number; outcome: string; message?: string }[] }>('/api/import/csv/commit', {
          method: 'POST',
          body: {
            duplicateMode,
            rows: chunk.map((c) => ({
              index: c.index, key: c.chosen, status: c.status, rating: c.rating, favorite: c.favorite, tags: c.tags, collections: c.collections,
              review: c.review, notes: c.notes, startedOn: c.startedOn, completedOn: c.completedOn, watchedOn: c.watchedOn,
            })),
          },
        });
        for (const res of r.results) {
          const row = rows[res.index];
          out.push({ title: row.match?.candidates.find((c) => c.key === row.chosen)?.title ?? row.title, outcome: res.outcome, message: res.message ?? row.problems[0] });
        }
        setProgress({ label: 'Importing', done: Math.min(ready.length, i + 20), total: ready.length });
      }
      void qc.invalidateQueries();
    } catch (err) {
      setError(`${(err as Error).message} Rows imported so far are saved; re-running is safe.`);
    } finally {
      setProgress(null);
      setReport(out);
      setStep('done');
    }
  }

  if (step === 'done' && report) return <ImportReport results={report} error={error} />;

  const counts = {
    exact: rows.filter((r) => r.match?.status === 'exact').length,
    uncertain: rows.filter((r) => r.match?.status === 'uncertain').length,
    unmatched: rows.filter((r) => r.match?.status === 'unmatched' || (!r.match && !r.duplicateInFile && !progress)).length,
    dup: rows.filter((r) => r.duplicateInFile).length,
    ready: rows.filter((r) => r.chosen && r.chosen !== 'skip' && !r.duplicateInFile).length,
    undecided: rows.filter((r) => r.match?.status === 'uncertain' && !r.chosen).length,
  };

  return (
    <div className="mt-6 space-y-4">
      <ol className="flex gap-4 text-[13px] font-semibold text-muted" aria-label="Steps">
        {['Choose file', 'Map columns', 'Review matches'].map((s, i) => {
          const idx = ['choose', 'map', 'match'].indexOf(step);
          return (
            <li key={s} className={cx('flex items-center gap-1.5', i === idx && 'text-accent', i < idx && 'text-ink')} aria-current={i === idx ? 'step' : undefined}>
              <span className="num flex h-6 w-6 items-center justify-center rounded-full border border-current text-[12px]">{i < idx ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
              <span className="hidden sm:inline">{s}</span>
            </li>
          );
        })}
      </ol>
      {error && <ErrorNote message={error} />}

      {step === 'choose' && (
        <>
          <FilePicker accept=".csv,text/csv" onFile={onFile} label="Choose a .csv file" />
          <button className="btn-ghost" onClick={onCancel}>
            Back
          </button>
        </>
      )}

      {step === 'map' && (
        <div className="card p-4 sm:p-5">
          <p className="font-semibold">{fileName}</p>
          <p className="text-[14px] text-muted">{raw.length} rows. Match each field to a column in your file. Only Title is required.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {TARGET_FIELDS.map((f) => (
              <div key={f.id}>
                <label className="label" htmlFor={`map-${f.id}`}>
                  {f.label}
                  {'required' in f && f.required ? ' *' : ''}
                </label>
                <select id={`map-${f.id}`} className="field !py-2" value={mapping[f.id] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [f.id]: e.target.value || undefined }))}>
                  <option value="">Not in file</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          {mapping.rating && (
            <fieldset className="mt-4">
              <legend className="label">Your file&apos;s rating scale</legend>
              <div className="flex gap-1.5">
                {([5, 10, 100] as const).map((s) => (
                  <button key={s} className="chip" aria-pressed={scale === s} onClick={() => setScale(s)}>
                    Out of {s}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[12px] text-faint">Converted to 0.5–10. Blank or zero ratings import as Unrated.</p>
            </fieldset>
          )}
          <h3 className="mt-5 text-[13px] font-semibold text-muted">Preview</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="text-muted">
                <tr>
                  <th className="py-1.5 pr-3 font-semibold">Title</th>
                  <th className="py-1.5 pr-3 font-semibold">Year</th>
                  <th className="py-1.5 pr-3 font-semibold">Type</th>
                  <th className="py-1.5 pr-3 font-semibold">Status</th>
                  <th className="py-1.5 pr-3 font-semibold">Rating</th>
                  <th className="py-1.5 font-semibold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {preview.map((r) => (
                  <tr key={r.index}>
                    <td className="py-1.5 pr-3">{r.title || <span className="text-danger">missing</span>}</td>
                    <td className="num py-1.5 pr-3">{r.year ?? '—'}</td>
                    <td className="py-1.5 pr-3">{r.kind ?? 'any'}</td>
                    <td className="py-1.5 pr-3">{r.status ? STATUS_LABEL[r.status] : '—'}</td>
                    <td className="num py-1.5 pr-3">{formatRating(r.rating)}</td>
                    <td className="max-w-[200px] truncate py-1.5">{r.notes || r.review || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 flex gap-2">
            <button className="btn-primary" disabled={!mapping.title && !mapping.tmdbId} onClick={startMatching}>
              Find matches
            </button>
            <button className="btn-ghost" onClick={() => setStep('choose')}>
              Back
            </button>
          </div>
        </div>
      )}

      {step === 'match' && (
        <div className="space-y-4">
          {progress && (
            <div className="card p-4" role="status">
              <p className="flex items-center gap-2 text-[14px] font-semibold">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {progress.label} {progress.done}/{progress.total}
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-sunken">
                <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2 text-[13px]">
            <button className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
              All {rows.length}
            </button>
            <button className="chip" aria-pressed={filter === 'uncertain'} onClick={() => setFilter('uncertain')}>
              <HelpCircle className="h-3.5 w-3.5" aria-hidden /> Needs a decision {counts.uncertain}
            </button>
            <button className="chip" aria-pressed={filter === 'unmatched'} onClick={() => setFilter('unmatched')}>
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Not found {counts.unmatched}
            </button>
            <span className="self-center text-muted">
              {counts.exact} matched exactly{counts.dup ? ` · ${counts.dup} duplicate rows` : ''}
            </span>
          </div>
          <ul className="divide-y divide-line rounded-stub border border-line bg-surface">
            {rows
              .filter((r) => (filter === 'all' ? true : filter === 'uncertain' ? r.match?.status === 'uncertain' : r.match?.status === 'unmatched'))
              .slice(0, 300)
              .map((r) => (
                <MatchRow key={r.index} row={r} onChoose={(key) => setRows((prev) => prev.map((x) => (x.index === r.index ? { ...x, chosen: key } : x)))} />
              ))}
          </ul>
          {!progress && (
            <div className="card p-4">
              <fieldset>
                <legend className="label">If a title is already in your library</legend>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { v: 'skip' as const, l: 'Skip it' },
                    { v: 'fill' as const, l: 'Fill in blanks only' },
                    { v: 'overwrite' as const, l: 'Overwrite with file' },
                  ].map((o) => (
                    <button key={o.v} className="chip" aria-pressed={duplicateMode === o.v} onClick={() => setDuplicateMode(o.v)}>
                      {o.l}
                    </button>
                  ))}
                </div>
                {duplicateMode === 'overwrite' && <p className="mt-1.5 text-[12px] text-hold">Overwrite replaces existing notes and ratings for matching titles.</p>}
              </fieldset>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button className="btn-primary" onClick={commit} disabled={!counts.ready}>
                  Import {counts.ready} title{counts.ready === 1 ? '' : 's'}
                </button>
                {counts.undecided > 0 && <span className="text-[13px] text-muted">{counts.undecided} uncertain rows won&apos;t be imported unless you pick a match.</span>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MatchRow({ row, onChoose }: { row: RowState; onChoose: (key: string | null) => void }) {
  const m = row.match;
  return (
    <li className="p-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="num text-[12px] text-faint">Row {row.index + 2}</span>
        <span className="font-semibold">{row.title || '(no title)'}</span>
        {row.year && <span className="num text-[13px] text-muted">{row.year}</span>}
        <span className="ml-auto text-[12px] font-semibold">
          {row.duplicateInFile ? (
            <span className="text-muted">Duplicate in file</span>
          ) : !m ? (
            <span className="text-faint">Waiting…</span>
          ) : row.chosen === 'skip' ? (
            <span className="text-muted">Skipped</span>
          ) : row.chosen ? (
            <span className="text-watching">{m.status === 'exact' ? 'Exact match' : 'Confirmed'}</span>
          ) : m.status === 'uncertain' ? (
            <span className="text-hold">Pick the right one</span>
          ) : (
            <span className="text-danger">Not found</span>
          )}
        </span>
      </div>
      {row.problems.length > 0 && <p className="mt-0.5 text-[12px] text-hold">{row.problems.join(' · ')}</p>}
      {m && m.candidates.length > 0 && !row.duplicateInFile && (
        <div className="scrollbar-none -mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
          {m.candidates.map((c) => (
            <button
              key={c.key}
              onClick={() => onChoose(row.chosen === c.key ? null : c.key)}
              aria-pressed={row.chosen === c.key}
              className={cx('flex w-[220px] shrink-0 gap-2 rounded-stub border p-2 text-left', row.chosen === c.key ? 'border-accent bg-accent-soft' : 'border-line hover:border-ink/30')}
            >
              <div className="w-10 shrink-0">
                <Poster path={c.posterPath} title={c.title} sizes="40px" />
              </div>
              <div className="min-w-0">
                <p className="line-clamp-2 text-[13px] font-semibold leading-tight">{c.title}</p>
                <p className="num text-[12px] text-muted">
                  {c.year ?? '?'} · {c.kind === 'movie' ? 'Movie' : 'Series'}
                  {c.countries.length ? ` · ${c.countries.join(', ')}` : ''}
                </p>
                {c.originalTitle && c.originalTitle !== c.title && <p className="truncate text-[11px] text-faint">{c.originalTitle}</p>}
              </div>
            </button>
          ))}
          <button onClick={() => onChoose(row.chosen === 'skip' ? null : 'skip')} className={cx('flex w-[90px] shrink-0 flex-col items-center justify-center gap-1 rounded-stub border text-[12px] font-semibold', row.chosen === 'skip' ? 'border-ink bg-sunken' : 'border-dashed border-line text-muted')}>
            <X className="h-4 w-4" aria-hidden /> Skip
          </button>
        </div>
      )}
      {m && m.status === 'unmatched' && row.title && (
        <Link href={`/add?title=${encodeURIComponent(row.title)}${row.year ? `&year=${row.year}` : ''}`} target="_blank" className="mt-1 inline-block text-[12px] font-semibold text-accent hover:underline">
          Add “{row.title}” manually
        </Link>
      )}
    </li>
  );
}

function ImportReport({ results, error }: { results: { title: string; outcome: string; message?: string }[]; error: string | null }) {
  const by = (o: string[]) => results.filter((r) => o.includes(r.outcome));
  const ok = by(['created', 'merged', 'overwritten', 'updated']);
  const skipped = by(['skipped_duplicate', 'skipped', 'duplicate_in_file']);
  const failed = by(['failed', 'unmatched']);
  return (
    <div className="mt-6 space-y-4">
      {error && <ErrorNote message={error} />}
      <div className="card p-5">
        <p className="font-display text-[22px] font-medium">Import finished</p>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
          <div>
            <dt className="text-[12px] text-muted">Imported</dt>
            <dd className="num font-display text-[28px] text-watching">{ok.length}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-muted">Skipped</dt>
            <dd className="num font-display text-[28px]">{skipped.length}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-muted">Not imported</dt>
            <dd className="num font-display text-[28px] text-danger">{failed.length}</dd>
          </div>
        </dl>
        <div className="mt-4 flex gap-2">
          <Link href="/library?sort=added" className="btn-primary">
            Open library
          </Link>
        </div>
      </div>
      {(failed.length > 0 || skipped.length > 0) && (
        <ul className="divide-y divide-line rounded-stub border border-line bg-surface text-[14px]">
          {[...failed, ...skipped].map((r, i) => (
            <li key={`${r.title}-${i}`} className="flex flex-wrap gap-x-3 px-3 py-2">
              <span className="font-semibold">{r.title}</span>
              <span className="text-muted">{r.outcome.replace(/_/g, ' ')}</span>
              {r.message && <span className="text-muted">· {r.message}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FilePicker({ accept, onFile, label }: { accept: string; onFile: (f: File) => void; label: string }) {
  return (
    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-line bg-surface px-6 py-10 text-center hover:border-accent">
      <span className="btn-primary pointer-events-none">{label}</span>
      <span className="text-[13px] text-muted">The file is read on your device before anything is sent.</span>
      <input type="file" accept={accept} className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </label>
  );
}
