'use client';

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Search, Shuffle, CalendarClock, Check, Upload } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useSession } from '@/components/providers';
import { ErrorNote, Poster, RatingBadge, cx } from '@/components/ui';
import { QuickAdd } from '@/components/quick-add';
import type { HomeCard } from '@/server/insights';
import { useInvalidateLibrary } from '@/lib/client/hooks';

interface HomeData {
  counts: { total: number; watching: number; planned: number; completed: number };
  continueTracking: (HomeCard & { nextSeason: number | null; nextEpisode: number | null; nextName: string | null; watched: number; aired: number })[];
  recentlyAdded: HomeCard[];
  recentlyRated: HomeCard[];
  nextPicks: HomeCard[];
  upNext: { key: string; title: string; posterPath: string | null; seasonNumber: number; episodeNumber: number; airDate: string | null; name: string | null }[];
  recommendations: { key: string; title: string; year: number | null; posterPath: string | null; because: string[] }[];
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomePage() {
  const { user } = useSession();
  const q = useQuery({ queryKey: ['home'], queryFn: () => api<HomeData>('/api/home') });

  if (q.isPending) {
    return (
      <div aria-busy="true">
        <div className="skeleton h-10 w-64" />
        <div className="mt-8 flex gap-4 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton aspect-[2/3] w-[140px] shrink-0 rounded-poster" />
          ))}
        </div>
      </div>
    );
  }
  if (q.isError) return <ErrorNote message={(q.error as Error).message} onRetry={() => q.refetch()} />;
  const d = q.data;

  if (!d.counts.total) {
    return (
      <div className="mx-auto max-w-xl pt-6">
        <h1 className="font-display text-[34px] font-medium leading-tight tracking-[-0.015em] sm:text-[44px]">Start your collection.</h1>
        <p className="mt-3 text-[17px] text-muted">Find something you loved, something you&apos;re halfway through, or something you keep meaning to watch. Save it. Everything else can come later.</p>
        <div className="mt-8 rounded-[14px] border border-line bg-surface">
          <ol className="divide-y divide-line">
            {[
              ['Search', 'Any title, in any language. Try a K-drama, a Telugu film, or an anime.'],
              ['Save', 'One tap. No rating or notes required.'],
              ['Write and rate', 'When you want to. Your notes stay private.'],
            ].map(([h, b], i) => (
              <li key={h} className="flex gap-4 p-4">
                <span className="num flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent font-display text-[15px] text-accent">{i + 1}</span>
                <div>
                  <p className="font-semibold">{h}</p>
                  <p className="text-[14px] text-muted">{b}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="perf" />
          <div className="flex flex-wrap gap-2 p-4">
            <Link href="/search" className="btn-primary">
              <Search className="h-4 w-4" aria-hidden /> Find your first title
            </Link>
            <Link href="/import" className="btn-ghost">
              <Upload className="h-4 w-4" aria-hidden /> Import a list
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[14px] text-muted">{greeting()}{user.email ? `, ${user.email.split('@')[0]}` : ''}.</p>
          <h1 className="mt-1 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] sm:text-[38px]">
            {d.counts.watching ? `${d.counts.watching} in progress, ${d.counts.planned} waiting.` : `${d.counts.total} titles kept.`}
          </h1>
        </div>
        <Link href="/pick" className="btn-quiet">
          <Shuffle className="h-4 w-4" aria-hidden /> Pick something for me
        </Link>
      </header>

      {d.continueTracking.length > 0 && (
        <Shelf title="Continue tracking" href="/library?statuses=watching">
          {d.continueTracking.map((c) => (
            <ContinueCard key={c.entryId} c={c} />
          ))}
        </Shelf>
      )}

      {d.upNext.length > 0 && (
        <section aria-labelledby="upnext-h">
          <h2 id="upnext-h" className="section-title mb-3">Airing soon</h2>
          <ul className="divide-y divide-line rounded-stub border border-line bg-surface">
            {d.upNext.map((u) => (
              <li key={`${u.key}-${u.seasonNumber}-${u.episodeNumber}`}>
                <Link href={`/title/${u.key}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken/50">
                  <CalendarClock className="h-4 w-4 shrink-0 text-hold" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-[14px]">
                    <strong className="font-semibold">{u.title}</strong> <span className="text-muted">S{u.seasonNumber} E{u.episodeNumber}</span>
                  </span>
                  <span className="num shrink-0 text-[13px] text-muted">{u.airDate ? new Date(`${u.airDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'TBA'}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[12px] text-faint">Air dates come from the catalog and can change. Shown in your local calendar.</p>
        </section>
      )}

      {d.nextPicks.length > 0 && (
        <Shelf title="Your next picks" href="/library?statuses=plan_to_watch" hint="From your Plan to watch list: favorites and collection picks first, then the ones waiting longest.">
          {d.nextPicks.map((c) => (
            <PosterTile key={c.entryId} c={c} />
          ))}
        </Shelf>
      )}

      <Shelf title="Recently added" href="/library?sort=added">
        {d.recentlyAdded.map((c) => (
          <PosterTile key={c.entryId} c={c} />
        ))}
      </Shelf>

      {d.recentlyRated.length > 0 && (
        <Shelf title="Recently rated" href="/library?sort=rating&rated=rated">
          {d.recentlyRated.map((c) => (
            <PosterTile key={c.entryId} c={c} showRating />
          ))}
        </Shelf>
      )}

      {d.recommendations.length > 0 && (
        <Shelf title="You might like" hint="Based on titles you rated highly or favorited, using TMDB's related titles. No AI involved.">
          {d.recommendations.map((r) => (
            <li key={r.key} className="w-[132px] shrink-0 sm:w-[148px]">
              <Link href={`/title/${r.key}`} className="group block">
                <Poster path={r.posterPath} title={r.title} year={r.year} sizes="148px" />
                <p className="mt-2 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{r.title}</p>
              </Link>
              <p className="mt-0.5 line-clamp-2 text-[12px] text-muted">Because of {r.because.join(' and ')}</p>
              <div className="mt-2">
                <QuickAdd titleKey={r.key} title={r.title} saved={false} size="sm" />
              </div>
            </li>
          ))}
        </Shelf>
      )}
    </div>
  );
}

function Shelf({ title, href, hint, children }: { title: string; href?: string; hint?: string; children: React.ReactNode }) {
  const id = title.toLowerCase().replace(/\W+/g, '-');
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {href && (
          <Link href={href} className="text-[13px] font-semibold text-muted hover:text-accent">
            See all
          </Link>
        )}
      </div>
      {hint && <p className="-mt-2 mb-3 text-[13px] text-muted">{hint}</p>}
      <ul className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:gap-4 sm:px-6 lg:mx-0 lg:px-0">{children}</ul>
    </section>
  );
}

function PosterTile({ c, showRating }: { c: HomeCard; showRating?: boolean }) {
  return (
    <li className="w-[124px] shrink-0 sm:w-[140px]">
      <Link href={`/title/${c.key}`} className="group block">
        <Poster path={c.posterPath} title={c.title} year={c.year} sizes="140px" />
        <p className="mt-2 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{c.title}</p>
        <div className="mt-0.5 flex items-center gap-2">
          {showRating ? <RatingBadge value={c.rating} size="sm" /> : <span className="num text-[12px] text-muted">{c.year ?? ''}</span>}
        </div>
      </Link>
    </li>
  );
}

function ContinueCard({ c }: { c: HomeData['continueTracking'][number] }) {
  const { write } = useSession();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const pct = c.aired ? Math.round((c.watched / c.aired) * 100) : 0;
  const isTv = c.kind === 'tv';
  return (
    <li className="w-[260px] shrink-0 sm:w-[300px]">
      <div className="flex h-full gap-3 rounded-stub border border-line bg-surface p-2.5">
        <Link href={`/title/${c.key}`} className="relative w-[72px] shrink-0">
          <Poster path={c.posterPath} title={c.title} year={c.year} sizes="72px" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <Link href={`/title/${c.key}`} className="line-clamp-2 text-[14px] font-semibold leading-tight hover:text-accent">
            {c.title}
          </Link>
          {isTv ? (
            <>
              <p className="num mt-1 text-[12px] text-muted">
                {c.watched}/{c.aired} episodes
              </p>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
                <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
              </div>
              {c.nextSeason !== null ? (
                <button
                  className={cx('btn-quiet mt-auto !min-h-[38px] !justify-start !px-3 !text-[12px]')}
                  onClick={async () => {
                    const detail = await api<{ entry: { progress: { next: { id: string } | null } | null } | null }>(`/api/titles/${encodeURIComponent(c.key)}`).catch(() => null);
                    const nextId = detail?.entry?.progress?.next?.id;
                    if (!nextId) return;
                    const r = await write({ url: `/api/library/${c.entryId}/progress`, method: 'POST', body: { episodeIds: [nextId], watched: true }, label: `S${c.nextSeason} E${c.nextEpisode}` });
                    if (r.ok) {
                      if (!r.queued) toast.success(`Watched S${c.nextSeason} E${c.nextEpisode} of ${c.title}`);
                      void qc.invalidateQueries({ queryKey: ['home'] });
                      invalidate();
                    }
                  }}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden /> Watched S{c.nextSeason} E{c.nextEpisode}
                </button>
              ) : (
                <p className="mt-auto text-[12px] text-muted">Caught up</p>
              )}
            </>
          ) : (
            <p className="mt-1 text-[12px] text-muted">Movie in progress</p>
          )}
        </div>
      </div>
    </li>
  );
}

