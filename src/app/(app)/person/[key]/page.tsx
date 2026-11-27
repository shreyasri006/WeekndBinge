'use client';

import { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { api } from '@/lib/client/api';
import { ErrorNote, Portrait, Poster, RatingBadge, StatusChip, cx, kindLabel } from '@/components/ui';
import type { getPersonDetail } from '@/server/titles';
import type { WatchStatus } from '@/lib/config';
import { toast } from 'sonner';

type PersonData = Awaited<ReturnType<typeof getPersonDetail>>;

export default function PersonPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['person', key], queryFn: () => api<PersonData>(`/api/people/${encodeURIComponent(key)}`) });
  const [kind, setKind] = useState<'all' | 'movie' | 'tv'>('all');
  const [dept, setDept] = useState<'all' | 'Acting' | 'crew'>('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [showBio, setShowBio] = useState(false);
  const [limit, setLimit] = useState(40);

  const credits = useMemo(() => {
    const list = q.data?.filmography ?? [];
    return list.filter(
      (c) =>
        (kind === 'all' || c.mediaType === kind) &&
        (dept === 'all' || (dept === 'Acting' ? c.department === 'Acting' : c.department !== 'Acting')) &&
        (!onlyMine || c.library),
    );
  }, [q.data, kind, dept, onlyMine]);

  if (q.isPending) {
    return (
      <div className="grid grid-cols-[110px_1fr] gap-5 sm:grid-cols-[180px_1fr]" aria-busy="true">
        <div className="skeleton aspect-[2/3] rounded-poster" />
        <div>
          <div className="skeleton h-9 w-1/2" />
          <div className="skeleton mt-3 h-4 w-1/3" />
        </div>
      </div>
    );
  }
  if (q.isError) return <ErrorNote message={(q.error as Error).message} onRetry={() => q.refetch()} />;
  const { person, filmography } = q.data;
  const mine = filmography.filter((c) => c.library);
  const rated = mine.filter((c) => c.library?.rating != null);
  const avg = rated.length ? rated.reduce((a, c) => a + (c.library!.rating ?? 0), 0) / rated.length : null;
  const bio = person.biography ?? '';

  return (
    <div>
      {q.data.stale && <ErrorNote className="mb-4" message={`${q.data.error ?? 'Could not refresh.'} Showing details saved earlier.`} />}
      <header className="grid grid-cols-[110px_1fr] gap-5 sm:grid-cols-[180px_1fr] sm:gap-8">
        <Portrait path={person.profilePath} name={person.name} className="shadow-lift" />
        <div className="min-w-0 self-center">
          <h1 className="font-display text-[28px] font-medium leading-tight tracking-[-0.015em] sm:text-[40px]">{person.name}</h1>
          {person.originalName && person.originalName !== person.name && <p className="text-[16px] text-muted">{person.originalName}</p>}
          <p className="mt-2 text-[14px] text-muted">
            {[
              person.knownForDepartment,
              person.birthday ? `Born ${new Date(`${person.birthday}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' })}` : null,
              person.placeOfBirth,
              person.deathday ? `Died ${new Date(`${person.deathday}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' })}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <button
            className={cx('btn-quiet mt-4', person.favorite && '!border-accent !bg-accent-soft !text-accent')}
            aria-pressed={person.favorite}
            onClick={async () => {
              try {
                await api(`/api/people/${encodeURIComponent(key)}/favorite`, { method: 'PUT', body: { favorite: !person.favorite } });
                void qc.invalidateQueries({ queryKey: ['person', key] });
                toast.success(person.favorite ? 'Removed from favorite people' : 'Added to favorite people');
              } catch (err) {
                toast.error((err as Error).message);
              }
            }}
          >
            <Heart className={cx('h-4 w-4', person.favorite && 'fill-current')} aria-hidden /> {person.favorite ? 'Favorite person' : 'Add to favorite people'}
          </button>
        </div>
      </header>

      {bio && (
        <section className="mt-6 max-w-prose">
          <p className={cx('whitespace-pre-line text-[15px] leading-relaxed', !showBio && 'line-clamp-4')}>{bio}</p>
          {bio.length > 320 && (
            <button className="mt-1 text-[13px] font-semibold text-accent" onClick={() => setShowBio((v) => !v)}>
              {showBio ? 'Show less' : 'Read more'}
            </button>
          )}
        </section>
      )}

      {mine.length > 0 && (
        <section className="mt-8" aria-labelledby="mine-h">
          <div className="flex items-baseline justify-between">
            <h2 id="mine-h" className="section-title">
              In your library
            </h2>
            <p className="num text-[13px] text-muted">
              {mine.length} title{mine.length === 1 ? '' : 's'}
              {avg !== null ? ` · you rate them ${avg.toFixed(1)} on average` : ''}
            </p>
          </div>
          <ul className="scrollbar-none -mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {mine.map((c) => (
              <li key={c.key} className="w-[120px] shrink-0">
                <Link href={`/title/${c.key}`} className="group block">
                  <Poster path={c.posterPath} title={c.title} year={c.year} sizes="120px" />
                  <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{c.title}</p>
                  <RatingBadge value={c.library!.rating} size="sm" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8" aria-labelledby="film-h">
        <h2 id="film-h" className="section-title">
          Filmography
        </h2>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter credits">
          {(['all', 'movie', 'tv'] as const).map((k) => (
            <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === 'all' ? 'All' : k === 'movie' ? 'Movies' : 'TV'}
            </button>
          ))}
          <span className="mx-1 w-px bg-line" />
          {(['all', 'Acting', 'crew'] as const).map((k) => (
            <button key={k} className="chip" aria-pressed={dept === k} onClick={() => setDept(k)}>
              {k === 'all' ? 'Any role' : k === 'Acting' ? 'Acting' : 'Behind the camera'}
            </button>
          ))}
          <button className="chip" aria-pressed={onlyMine} onClick={() => setOnlyMine((v) => !v)}>
            In my library
          </button>
        </div>
        {credits.length === 0 ? (
          <p className="mt-4 text-[14px] text-muted">No credits match. The provider&apos;s credit list may be incomplete.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {credits.slice(0, limit).map((c) => (
              <li key={c.key}>
                <Link href={`/title/${c.key}`} className="group flex items-center gap-3 py-2.5">
                  <span className="num w-11 shrink-0 text-[13px] text-faint">{c.year ?? '—'}</span>
                  <div className="relative w-10 shrink-0">
                    <Poster path={c.posterPath} title={c.title} sizes="40px" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold group-hover:text-accent">{c.title}</p>
                    <p className="truncate text-[12px] text-muted">
                      {kindLabel(c.mediaType)}
                      {c.roles.length ? ` · ${c.roles.join(', ').replace(/\s*\(voice\)/gi, ' (voice)')}` : ''}
                      {c.episodeCount ? ` · ${c.episodeCount} ep` : ''}
                    </p>
                  </div>
                  {c.library ? (
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <RatingBadge value={c.library.rating} size="sm" />
                      <StatusChip status={c.library.status as WatchStatus} short />
                    </div>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {credits.length > limit && (
          <button className="btn-quiet mt-3" onClick={() => setLimit((l) => l + 60)}>
            Show more ({credits.length - limit} left)
          </button>
        )}
      </section>
    </div>
  );
}
