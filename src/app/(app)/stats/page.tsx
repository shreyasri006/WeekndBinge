'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/client/api';
import { EmptyState, ErrorNote, Portrait, Poster, RatingBadge } from '@/components/ui';
import { languageName } from '@/lib/classification';
import type { getStats } from '@/server/insights';

type Stats = Awaited<ReturnType<typeof getStats>>;

export default function StatsPage() {
  return (
    <Suspense>
      <StatsInner />
    </Suspense>
  );
}

function hours(min: number) {
  if (min < 90) return `${min} min`;
  const h = Math.round(min / 60);
  return h >= 48 ? `${(h / 24).toFixed(1)} days` : `${h} hours`;
}

function StatsInner() {
  const params = useSearchParams();
  const router = useRouter();
  const year = Number(params.get('year')) || undefined;
  const q = useQuery({ queryKey: ['stats', year ?? 'all'], queryFn: () => api<Stats>(`/api/stats${year ? `?year=${year}` : ''}`) });
  const [howOpen, setHowOpen] = useState(false);

  const setYear = (y?: number) => router.replace(y ? `/stats?year=${y}` : '/stats', { scroll: false });

  if (q.isPending) return <div className="skeleton h-64 w-full rounded-stub" aria-busy="true" />;
  if (q.isError) return <ErrorNote message={(q.error as Error).message} onRetry={() => q.refetch()} />;
  const s = q.data;
  const t = s.totals;
  const empty = t.entries === 0;
  const totalMinutes = s.time.movie_minutes + s.time.episode_minutes;

  return (
    <div className="mx-auto max-w-[1000px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">{year ? `Your ${year} in review` : 'Your stats'}</h1>
          <p className="text-[14px] text-muted">{year ? 'Everything you finished, rated, and watched this year.' : 'All time. Pick a year for a year-in-review.'}</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period">
          <button className="chip" aria-pressed={!year} onClick={() => setYear()}>
            All time
          </button>
          {s.years.slice(0, 6).map((y) => (
            <button key={y} className="chip num" aria-pressed={year === y} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
      </div>

      {empty ? (
        <EmptyState title="No stats yet" body="Save and finish a few titles, and this page fills in." action={<Link href="/search" className="btn-primary">Find a title</Link>} />
      ) : (
        <div className="mt-6 space-y-8">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label="Movies finished" value={t.movies_completed} />
            <Tile label="Series finished" value={t.series_completed} />
            <Tile label="Series in progress" value={t.series_in_progress} note="Partially watched, not counted as finished" />
            <Tile label="Estimated watch time" value={totalMinutes ? hours(totalMinutes) : '—'} note="Estimate from runtimes" />
          </dl>

          {s.highlights && s.highlights.length > 0 && (
            <section aria-labelledby="hl-h">
              <h2 id="hl-h" className="section-title mb-3">Highest rated of {year}</h2>
              <ol className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                {s.highlights.map((h, i) => (
                  <li key={h.key} className="w-[120px] shrink-0">
                    <Link href={`/title/${h.key}`} className="group block">
                      <div className="relative">
                        <Poster path={h.posterPath} title={h.title} sizes="120px" />
                        <span className="num absolute left-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-surface font-display text-[14px] font-semibold shadow-lift">{i + 1}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{h.title}</p>
                      <RatingBadge value={h.rating} size="sm" />
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div className="grid gap-8 lg:grid-cols-2">
            <ChartCard title="Rating distribution" caption={`${t.rated} rated · ${t.unrated} unrated (unrated titles aren't counted as zero)`}>
              <RatingHistogram data={s.ratingDistribution} />
            </ChartCard>
            <ChartCard title={year ? `Activity in ${year}` : 'Activity, last 12 months'} caption="Episodes checked off per month. Finished viewings without a date aren't placed on the timeline.">
              <ActivityChart data={s.activity} />
            </ChartCard>
          </div>

          <div className="grid gap-8 lg:grid-cols-3">
            <Breakdown title="By country" rows={s.byCountry.map((r) => ({ label: r.code === '??' ? 'Unknown' : r.name, value: r.count }))} />
            <Breakdown title="By original language" rows={s.byLanguage.map((r) => ({ label: r.code ? r.name ?? languageName(r.code) : 'Unknown', value: r.count }))} />
            <Breakdown title="By genre" rows={s.byGenre.map((r) => ({ label: r.name, value: r.count }))} />
          </div>

          <section aria-labelledby="cast-h">
            <h2 id="cast-h" className="section-title mb-3">Most-watched cast</h2>
            {s.topCast.length === 0 ? (
              <p className="text-[14px] text-muted">Not enough data yet. Someone needs to appear in at least two of your watched titles.</p>
            ) : (
              <ul className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                {s.topCast.map((p) => (
                  <li key={p.key} className="w-[104px] shrink-0">
                    <Link href={`/person/${p.key}`} className="group block">
                      <Portrait path={p.profilePath} name={p.name} />
                      <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{p.name}</p>
                      <p className="num text-[12px] text-muted">{p.titles} titles</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-stub border border-line bg-surface">
            <button className="flex min-h-[48px] w-full items-center justify-between px-4 text-left text-[14px] font-semibold" aria-expanded={howOpen} onClick={() => setHowOpen((v) => !v)}>
              How these numbers are calculated
              <span className="text-muted">{howOpen ? 'Hide' : 'Show'}</span>
            </button>
            {howOpen && (
              <ul className="list-disc space-y-1.5 border-t border-line px-8 py-4 text-[14px] text-muted">
                <li>A movie counts as finished when it has a diary entry{year ? ' dated in this year' : ' or is marked Completed'}. A series counts as finished only when marked Completed{year ? ' with a finish date in this year' : ''}.</li>
                <li>Series with some episodes watched but not completed are counted as in progress, never as finished.</li>
                <li>Country, language, and genre breakdowns count each title once, however many times you watched it.</li>
                <li>Estimated watch time = movie runtime × each finished viewing + episode runtime × each episode checked off. Rewatches count as extra viewing time{s.time.rewatch_minutes ? ` (${hours(s.time.rewatch_minutes)} of the total are rewatches)` : ''}.</li>
                {(s.time.episodes_without_runtime > 0 || s.time.movies_without_runtime > 0) && (
                  <li>
                    {s.time.episodes_without_runtime} episodes and {s.time.movies_without_runtime} movies have no runtime in the catalog and add nothing to the estimate.
                  </li>
                )}
                {t.undated_completions > 0 && <li>{t.undated_completions} finished viewings have no date, so they appear in totals but not on the timeline or in a year.</li>}
                <li>Most-watched cast uses the top-billed cast of each watched title.</li>
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="rounded-stub border border-line bg-surface p-4">
      <dt className="text-[12px] font-semibold text-muted">{label}</dt>
      <dd className="num mt-1 font-display text-[30px] font-medium leading-none">{value}</dd>
      {note && <p className="mt-1.5 text-[11px] text-faint">{note}</p>}
    </div>
  );
}

function ChartCard({ title, caption, children }: { title: string; caption: string; children: React.ReactNode }) {
  return (
    <section className="rounded-stub border border-line bg-surface p-4" aria-label={title}>
      <h2 className="font-display text-[19px] font-medium">{title}</h2>
      <p className="mb-4 text-[12px] text-muted">{caption}</p>
      {children}
    </section>
  );
}

function RatingHistogram({ data }: { data: { rating: number; count: number }[] }) {
  const steps = Array.from({ length: 20 }, (_, i) => (i + 1) / 2);
  const map = new Map(data.map((d) => [Number(d.rating), d.count]));
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div>
      <div className="flex h-40 items-end gap-[2px]" role="img" aria-label="Number of titles at each rating">
        {steps.map((r) => {
          const n = map.get(r) ?? 0;
          return (
            <div key={r} className="group relative flex h-full flex-1 flex-col justify-end" title={`${r}: ${n} title${n === 1 ? '' : 's'}`}>
              <div className="w-full rounded-t-[4px] bg-accent" style={{ height: n ? `${Math.max(4, (n / max) * 100)}%` : '0%' }} />
              <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[11px] text-paper group-hover:block">
                {r}: {n}
              </span>
            </div>
          );
        })}
      </div>
      <div className="num mt-1 flex justify-between border-t border-line pt-1 text-[11px] text-faint">
        <span>0.5</span>
        <span>5</span>
        <span>10</span>
      </div>
      <table className="sr-only">
        <caption>Rating distribution</caption>
        <tbody>
          {steps.map((r) => (
            <tr key={r}>
              <th>{r}</th>
              <td>{map.get(r) ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActivityChart({ data }: { data: { month: string; episodes: number; finished: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.episodes));
  return (
    <div>
      <div className="flex h-40 items-end gap-1" role="img" aria-label="Episodes watched per month">
        {data.map((d) => (
          <div key={d.month} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.month}: ${d.episodes} episodes, ${d.finished} finished`}>
            <div className="w-full rounded-t-[4px] bg-accent" style={{ height: d.episodes ? `${Math.max(4, (d.episodes / max) * 100)}%` : '0%' }} />
            <span className="pointer-events-none absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[11px] text-paper group-hover:block">
              {d.episodes} eps · {d.finished} finished
            </span>
          </div>
        ))}
      </div>
      <div className="num mt-1 flex justify-between border-t border-line pt-1 text-[11px] text-faint">
        <span>{data[0] && new Date(`${data[0].month}-01T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })}</span>
        <span>{data.at(-1) && new Date(`${data.at(-1)!.month}-01T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })}</span>
      </div>
      <table className="sr-only">
        <caption>Monthly activity</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.month}>
              <th>{d.month}</th>
              <td>{d.episodes} episodes</td>
              <td>{d.finished} finished</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section aria-label={title}>
      <h2 className="mb-3 font-display text-[19px] font-medium">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-[14px] text-muted">Nothing watched in this period.</p>
      ) : (
        <ul className="space-y-2">
          {rows.slice(0, 8).map((r) => (
            <li key={r.label}>
              <div className="flex justify-between text-[13px]">
                <span className="truncate">{r.label}</span>
                <span className="num text-muted">{r.value}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-sunken">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(r.value / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
