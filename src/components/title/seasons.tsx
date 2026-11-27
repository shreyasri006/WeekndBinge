'use client';

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Eye, Loader2, CalendarClock, ListChecks, Lock } from 'lucide-react';
import { api, localDate } from '@/lib/client/api';
import { useSession } from '../providers';
import { Dialog, ErrorNote, cx } from '../ui';
import type { EpisodeView, ProgressSummary } from '@/server/progress';
import { TMDB_IMAGE_BASE } from '@/lib/config';
import { useInvalidateLibrary } from '@/lib/client/hooks';

interface SeasonData {
  entryId: string | null;
  cycle: number;
  episodes: EpisodeView[];
  seasonNumber: number;
  fetchError: string | null;
}

interface SeasonMeta {
  seasonNumber: number;
  name: string | null;
  airDate: string | null;
  episodeCount: number | null;
}

function fmtDate(d: string | null) {
  if (!d || d === '1900-01-01') return null;
  return new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function SeasonsPanel({
  titleKey,
  seasons,
  entryId,
  progress,
  status,
  episodeGroupCount,
  provider,
}: {
  titleKey: string;
  seasons: SeasonMeta[];
  entryId: string | null;
  progress: ProgressSummary | null;
  status: string | null;
  episodeGroupCount: number;
  provider: string | null;
}) {
  const regular = seasons.filter((s) => s.seasonNumber > 0);
  const specials = seasons.find((s) => s.seasonNumber === 0);
  const initial = progress?.next?.seasonNumber ?? regular[0]?.seasonNumber ?? 0;
  const [active, setActive] = useState<number>(initial);
  const tabs = [...regular, ...(specials ? [specials] : [])];

  if (!tabs.length) {
    return <p className="text-[14px] text-muted">The provider hasn't listed seasons for this series yet.</p>;
  }

  return (
    <div>
      <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0" role="tablist" aria-label="Seasons">
        {tabs.map((s) => (
          <button
            key={s.seasonNumber}
            role="tab"
            aria-selected={active === s.seasonNumber}
            className="chip shrink-0"
            data-active={active === s.seasonNumber}
            onClick={() => setActive(s.seasonNumber)}
          >
            {s.seasonNumber === 0 ? 'Specials' : `Season ${s.seasonNumber}`}
            {s.episodeCount != null && <span className="num text-faint">{s.episodeCount}</span>}
          </button>
        ))}
      </div>
      {active === 0 && (
        <p className="mb-2 mt-1 text-[13px] text-muted">
          Specials are tracked separately and don&apos;t count toward progress unless you include them.
        </p>
      )}
      {episodeGroupCount > 0 && provider === 'tmdb' && (
        <p className="mb-2 mt-1 text-[12px] text-faint">
          Episodes follow TMDB&apos;s default (aired) order. TMDB lists {episodeGroupCount} alternative ordering{episodeGroupCount === 1 ? '' : 's'} (for example DVD or story order), which aren&apos;t used for tracking.
        </p>
      )}
      <SeasonEpisodes key={active} titleKey={titleKey} seasonNumber={active} entryId={entryId} status={status} />
    </div>
  );
}

function SeasonEpisodes({ titleKey, seasonNumber, entryId, status }: { titleKey: string; seasonNumber: number; entryId: string | null; status: string | null }) {
  const qc = useQueryClient();
  const { preferences, write, online } = useSession();
  const invalidate = useInvalidateLibrary();
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{ ids: string[]; label: string; unaired: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const hideDetails = preferences.hideUnwatchedEpisodeDetails !== false;
  const queryKey = ['season', titleKey, seasonNumber];

  const q = useQuery({
    queryKey,
    queryFn: () => api<SeasonData>(`/api/titles/${encodeURIComponent(titleKey)}/seasons/${seasonNumber}`),
  });
  const episodes = useMemo(() => q.data?.episodes ?? [], [q.data]);
  const today = localDate();

  async function mark(ids: string[], watched: boolean, opts: { allowUnaired?: boolean; label?: string } = {}) {
    if (!entryId) return;
    const prev = qc.getQueryData<SeasonData>(queryKey);
    // Optimistic: flip checkmarks now.
    if (prev) {
      qc.setQueryData<SeasonData>(queryKey, {
        ...prev,
        episodes: prev.episodes.map((e) => (ids.includes(e.id) && (opts.allowUnaired || !watched || e.aired) ? { ...e, watched } : e)),
      });
    }
    setBusy(ids.length === 1 ? ids[0] : 'bulk');
    const r = await write({
      url: `/api/library/${entryId}/progress`,
      method: 'POST',
      body: { episodeIds: ids, watched, allowUnaired: opts.allowUnaired, today },
      label: opts.label ?? (watched ? 'Episode watched' : 'Episode unwatched'),
      onRollback: () => prev && qc.setQueryData(queryKey, prev),
    });
    setBusy(null);
    if (!r.ok || r.queued) return;
    const data = r.data as { changed: string[]; skippedUnaired: string[]; autoStatus: string | null; suggestCompleted: boolean; summary: ProgressSummary };
    void qc.invalidateQueries({ queryKey });
    void qc.invalidateQueries({ queryKey: ['title', titleKey] });
    invalidate();
    const changed = data.changed;
    if (ids.length > 1 || data.skippedUnaired.length) {
      toast.success(`${watched ? 'Marked' : 'Unmarked'} ${changed.length} episode${changed.length === 1 ? '' : 's'}`, {
        description: data.skippedUnaired.length ? `${data.skippedUnaired.length} unaired episode${data.skippedUnaired.length === 1 ? ' was' : 's were'} skipped.` : undefined,
        action: changed.length
          ? { label: 'Undo', onClick: () => void mark(changed, !watched, { allowUnaired: true, label: 'Undo episodes' }) }
          : undefined,
        duration: 8000,
      });
    } else if (watched && changed.length) {
      const ep = episodes.find((e) => e.id === changed[0]);
      toast.success(ep ? `Watched S${ep.seasonNumber} E${ep.episodeNumber}` : 'Episode watched', {
        description: data.autoStatus === 'watching' ? 'Status set to Watching.' : undefined,
        action: { label: 'Undo', onClick: () => void mark(changed, false, { label: 'Undo episode' }) },
      });
    }
    if (data.suggestCompleted && status !== 'completed') {
      toast('You’ve watched every aired episode.', {
        description: 'Mark the series completed?',
        duration: 12000,
        action: {
          label: 'Mark completed',
          onClick: () =>
            void write({ url: `/api/library/${entryId}`, method: 'PATCH', body: { status: 'completed' }, label: 'Completed' }).then(() => {
              void qc.invalidateQueries({ queryKey: ['title', titleKey] });
              invalidate();
            }),
        },
      });
    }
  }

  function requestBulk(upTo?: EpisodeView) {
    const targets = upTo ? episodes.filter((e) => e.episodeNumber <= upTo.episodeNumber) : episodes;
    const pending = targets.filter((e) => !e.watched);
    const aired = pending.filter((e) => e.aired);
    setConfirm({
      ids: aired.map((e) => e.id),
      unaired: pending.length - aired.length,
      label: upTo ? `Mark episodes 1–${upTo.episodeNumber} of ${seasonNumber === 0 ? 'Specials' : `Season ${seasonNumber}`} as watched?` : `Mark all aired episodes of ${seasonNumber === 0 ? 'Specials' : `Season ${seasonNumber}`} as watched?`,
    });
  }

  if (q.isPending) {
    return (
      <div className="mt-3 space-y-2" aria-busy="true">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="skeleton h-14 w-full rounded-stub" />
        ))}
      </div>
    );
  }
  if (q.isError) return <ErrorNote className="mt-3" message={online ? (q.error as Error).message : "You're offline and this season isn't saved on this device yet."} onRetry={() => q.refetch()} />;

  const watchedCount = episodes.filter((e) => e.watched).length;
  const firstUnwatched = episodes.find((e) => !e.watched && e.aired)?.episodeNumber ?? null;
  // Long seasons (e.g. anime with hundreds of episodes) render a window around your next episode.
  const nextIdx = Math.max(0, episodes.findIndex((e) => !e.watched));
  const start = showAll || episodes.length <= 30 ? 0 : Math.max(0, nextIdx - 5);
  const visible = showAll || episodes.length <= 30 ? episodes : episodes.slice(start, start + 25);
  const airedCount = episodes.filter((e) => e.aired).length;

  return (
    <div className="mt-2">
      {q.data?.fetchError && <ErrorNote className="mb-3" message={`${q.data.fetchError} Showing the episode list saved earlier.`} />}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="num text-[13px] text-muted">
          {entryId ? `${watchedCount} of ${airedCount} aired watched` : `${episodes.length} episodes`}
          {episodes.length > airedCount && ` · ${episodes.length - airedCount} upcoming`}
        </p>
        {entryId && airedCount > watchedCount && (
          <button className="btn-ghost !min-h-[36px] !px-3 !text-[13px]" onClick={() => requestBulk()} disabled={busy === 'bulk'}>
            <ListChecks className="h-4 w-4" aria-hidden /> Mark season watched
          </button>
        )}
      </div>
      {episodes.length === 0 && <p className="py-4 text-[14px] text-muted">No episodes listed for this season yet.</p>}
      <ol className="divide-y divide-line rounded-stub border border-line bg-surface">
        {visible.map((e) => {
          const isRevealed = revealed.has(e.id) || e.watched || !hideDetails || preferences.revealSpoilers;
          const date = fmtDate(e.airDate);
          return (
            <li key={e.id} className={cx('flex gap-3 px-3 py-3 sm:px-4', !e.aired && 'bg-sunken/40')}>
              {entryId ? (
                <button
                  className={cx(
                    'mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                    e.watched ? 'border-accent bg-accent text-accent-ink' : e.aired ? 'border-line text-transparent hover:border-accent hover:text-accent/50' : 'border-dashed border-line text-faint',
                  )}
                  aria-pressed={e.watched}
                  aria-label={`${e.watched ? 'Unmark' : 'Mark'} S${e.seasonNumber} E${e.episodeNumber}${e.aired ? '' : ' (not aired yet)'} as watched`}
                  disabled={busy === e.id}
                  onClick={() => {
                    if (!e.aired && !e.watched) {
                      setConfirm({ ids: [e.id], unaired: 0, label: `S${e.seasonNumber} E${e.episodeNumber} hasn't aired${date ? ` (airs ${date})` : ' (no air date yet)'}. Mark it watched anyway?` });
                      return;
                    }
                    void mark([e.id], !e.watched);
                  }}
                >
                  {busy === e.id ? <Loader2 className="h-4 w-4 animate-spin text-muted" aria-hidden /> : e.aired || e.watched ? <Check className="h-5 w-5" strokeWidth={3} aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}
                </button>
              ) : (
                <span className="num mt-1 w-8 shrink-0 text-center text-[13px] text-faint">{e.episodeNumber}</span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="num text-[12px] font-semibold text-faint">E{e.episodeNumber}</span>
                  <span className="text-[15px] font-medium">{isRevealed ? e.name ?? `Episode ${e.episodeNumber}` : `Episode ${e.episodeNumber}`}</span>
                  {e.previousCycles > 0 && <span className="text-[11px] font-semibold text-accent">Seen before</span>}
                </div>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] text-muted">
                  {!e.aired ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-hold">
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden /> {date ? `Airs ${date}` : 'Air date not announced'}
                    </span>
                  ) : (
                    date && <span>{date}</span>
                  )}
                  {e.runtime && <span>{e.runtime} min</span>}
                  {e.overview && !isRevealed && (
                    <button
                      className="inline-flex min-h-[28px] items-center gap-1 font-semibold hover:text-ink"
                      onClick={() => setRevealed((s) => new Set(s).add(e.id))}
                      aria-label={`Show synopsis for episode ${e.episodeNumber} (may contain spoilers)`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden /> Synopsis
                    </button>
                  )}
                  {entryId && !e.watched && e.aired && firstUnwatched !== null && e.episodeNumber > firstUnwatched && (
                    <button className="min-h-[28px] font-semibold text-accent hover:underline" onClick={() => requestBulk(e)}>
                      Mark up to here
                    </button>
                  )}
                </p>
                {e.overview && isRevealed && (
                  <div className="mt-1.5 flex gap-3">
                    {e.stillPath && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`${TMDB_IMAGE_BASE}/w185${e.stillPath}`} alt="" loading="lazy" className="hidden aspect-video w-32 shrink-0 rounded-md object-cover sm:block" />
                    )}
                    <p className="text-[14px] text-muted">{e.overview}</p>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {visible.length < episodes.length && (
        <button className="btn-quiet mt-3" onClick={() => setShowAll(true)}>
          Show all {episodes.length} episodes
        </button>
      )}

      <Dialog
        open={Boolean(confirm)}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Confirm episodes"
        size="sm"
        description={confirm?.label}
        footer={
          <>
            <button className="btn-ghost" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={!confirm?.ids.length}
              onClick={() => {
                if (!confirm) return;
                const single = confirm.ids.length === 1 && confirm.unaired === 0 && !episodes.find((x) => x.id === confirm.ids[0])?.aired;
                void mark(confirm.ids, true, { allowUnaired: single, label: 'Mark episodes' });
                setConfirm(null);
              }}
            >
              Mark {confirm?.ids.length ?? 0} watched
            </button>
          </>
        }
      >
        {confirm && confirm.unaired > 0 && (
          <p className="text-[14px] text-muted">
            {confirm.unaired} episode{confirm.unaired === 1 ? " hasn't" : "s haven't"} aired yet and will stay unwatched.
          </p>
        )}
        <p className="mt-2 text-[13px] text-faint">You can undo this right after.</p>
      </Dialog>
    </div>
  );
}
