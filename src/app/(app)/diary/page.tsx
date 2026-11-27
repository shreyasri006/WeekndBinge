'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useSession } from '@/components/providers';
import { EmptyState, ErrorNote, Poster, RatingBadge, RowSkeleton, Spoiler, cx } from '@/components/ui';

interface DiaryData {
  sessions: {
    id: string; entryId: string; key: string; title: string; year: number | null; kind: string; posterPath: string | null;
    cycle: number; isRewatch: boolean; startedOn: string | null; finishedOn: string | null; rating: number | null;
    note: string; noteSpoiler: boolean; createdAt: string; currentRating: number | null; status: string; episodesWatched: number;
  }[];
  episodeDays: { day: string; entryId: string; key: string; title: string; posterPath: string | null; episodes: number; first: string; last: string }[];
}

export default function DiaryPage() {
  const { preferences } = useSession();
  const [tab, setTab] = useState<'viewings' | 'episodes'>('viewings');
  const q = useQuery({ queryKey: ['diary', 'all'], queryFn: () => api<DiaryData>('/api/diary') });

  const groups = new Map<string, DiaryData['sessions']>();
  for (const s of q.data?.sessions ?? []) {
    const k = s.finishedOn ? new Date(`${s.finishedOn}T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : 'Date not recorded';
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }

  return (
    <div className="mx-auto max-w-[860px]">
      <h1 className="font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">Diary</h1>
      <p className="text-[14px] text-muted">Every viewing, kept separately. Rewatches never overwrite earlier entries.</p>
      <div className="mt-4 flex gap-2" role="tablist">
        <button role="tab" aria-selected={tab === 'viewings'} className="chip" data-active={tab === 'viewings'} onClick={() => setTab('viewings')}>
          Viewings
        </button>
        <button role="tab" aria-selected={tab === 'episodes'} className="chip" data-active={tab === 'episodes'} onClick={() => setTab('episodes')}>
          Episode log
        </button>
      </div>
      <div className="mt-5">
        {q.isPending && <RowSkeleton />}
        {q.isError && <ErrorNote message={(q.error as Error).message} onRetry={() => q.refetch()} />}
        {q.data && tab === 'viewings' && (
          q.data.sessions.length === 0 ? (
            <EmptyState title="Nothing logged yet" body="Mark a title completed or log a viewing from its page. Dates are optional and never guessed." />
          ) : (
            <div className="space-y-8">
              {[...groups.entries()].map(([month, list]) => (
                <section key={month} aria-label={month}>
                  <h2 className="mb-2 font-display text-[19px] font-medium text-muted">{month}</h2>
                  <ol className="divide-y divide-line rounded-stub border border-line bg-surface">
                    {list.map((s) => (
                      <li key={s.id} className="flex gap-3 p-3 sm:gap-4">
                        <div className="w-11 shrink-0 pt-0.5 text-center">
                          {s.finishedOn ? (
                            <span className="num block font-display text-[22px] font-medium leading-none text-accent">{new Date(`${s.finishedOn}T12:00:00`).getDate()}</span>
                          ) : (
                            <span className="block text-[10px] font-semibold leading-tight text-faint">no date</span>
                          )}
                        </div>
                        <Link href={`/title/${s.key}`} className="w-10 shrink-0">
                          <Poster path={s.posterPath} title={s.title} sizes="40px" />
                        </Link>
                        <div className="min-w-0 flex-1">
                          <Link href={`/title/${s.key}`} className="text-[15px] font-semibold hover:text-accent">
                            {s.title} <span className="num font-normal text-muted">{s.year ?? ''}</span>
                          </Link>
                          <p className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-muted">
                            <span className={cx(s.isRewatch && 'font-semibold text-accent')}>{s.isRewatch ? 'Rewatch' : 'First watch'}</span>
                            {s.kind === 'tv' && <span className="num">{s.episodesWatched} episodes</span>}
                          </p>
                          {s.note && (
                            <div className="mt-1 line-clamp-3 whitespace-pre-wrap font-display text-[15px] text-ink">
                              <Spoiler hidden={s.noteSpoiler && !preferences.revealSpoilers}>{s.note}</Spoiler>
                            </div>
                          )}
                        </div>
                        <RatingBadge value={s.rating ?? s.currentRating} size="sm" />
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )
        )}
        {q.data && tab === 'episodes' && (
          q.data.episodeDays.length === 0 ? (
            <EmptyState title="No episodes checked off yet" body="Tick episodes on a series page and they show up here by day." />
          ) : (
            <ol className="divide-y divide-line rounded-stub border border-line bg-surface">
              {q.data.episodeDays.map((d) => (
                <li key={`${d.day}-${d.entryId}`} className="flex items-center gap-3 p-3">
                  <span className="num w-[86px] shrink-0 text-[13px] text-muted">{new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  <Link href={`/title/${d.key}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold hover:text-accent">
                    {d.title}
                  </Link>
                  <span className="num shrink-0 text-[13px] text-muted">
                    {d.episodes} ep{d.episodes === 1 ? '' : 's'} · {d.first === d.last ? d.first : `${d.first}–${d.last}`}
                  </span>
                </li>
              ))}
            </ol>
          )
        )}
      </div>
    </div>
  );
}
