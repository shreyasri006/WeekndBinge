'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ExternalLink, Loader2, Plus, RefreshCw, Star, Youtube } from 'lucide-react';
import { useTitle, useSaveTitle, useEntryPatch } from '@/lib/client/hooks';
import { useSession } from '@/components/providers';
import { Dialog, ErrorNote, OfflineNote, Poster, RatingBadge, Spoiler, Stamp, StatusChip, cx, kindLabel } from '@/components/ui';
import { RatingControl } from '@/components/rating-control';
import { NotesEditor } from '@/components/title/notes-editor';
import { SeasonsPanel } from '@/components/title/seasons';
import { PersonalPanel, NextEpisodeButton, CompleteDialog } from '@/components/title/personal-panel';
import { DiaryPanel } from '@/components/title/diary-panel';
import { CastStrip } from '@/components/title/cast';
import { Availability } from '@/components/title/availability';
import { countryName, indianIndustry } from '@/lib/classification';
import { STATUSES, STATUS_LABEL, TMDB_IMAGE_BASE, type WatchStatus } from '@/lib/config';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useMediaQuery } from '@/lib/client/use-media';
import { ManualLink } from '@/components/title/manual-link';

function runtimeText(min: number | null) {
  if (!min) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m ? `${m}m` : ''}`.trim() : `${m}m`;
}

function Section({ id, title, children, aside }: { id: string; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="pt-8">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export default function TitlePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  const { online, preferences } = useSession();
  const q = useTitle(key);
  const save = useSaveTitle();
  const patch = useEntryPatch();
  const [saving, setSaving] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  if (q.isPending) return <TitleSkeleton />;
  if (q.isError || !q.data) {
    return (
      <div className="mx-auto max-w-xl py-10">
        {!online ? <OfflineNote>This title isn&apos;t saved on this device yet. Open it once while online to keep a copy.</OfflineNote> : <ErrorNote message={(q.error as Error)?.message ?? 'Could not load this title.'} onRetry={() => q.refetch()} />}
        <Link href="/library" className="btn-ghost mt-4">
          Back to library
        </Link>
      </div>
    );
  }

  const d = q.data;
  const t = d.title;
  const entry = d.entry;
  const showOriginal = t.originalTitle && t.originalTitle !== t.displayTitle;
  const origin = t.countries.filter((c) => c.role === 'origin');
  const countriesShown = origin.length ? origin : t.countries.filter((c) => c.role === 'production');
  const spoken = t.languages.filter((l) => l.role === 'spoken' && l.code !== t.originalLanguage);
  const industry = indianIndustry(t.effectiveCountries, t.originalLanguage);
  const trailers = t.videos.filter((v) => v.type === 'Trailer' || v.type === 'Teaser').slice(0, 3);
  const tmdbIdentity = t.identities.find((i) => i.provider === 'tmdb' && (i.mediaType === 'movie' || i.mediaType === 'tv'));

  const meta = [
    t.year ? String(t.year) : 'Year unknown',
    kindLabel(t.kind, t.format),
    t.kind === 'movie' ? runtimeText(t.runtime) : t.numberOfSeasons ? `${t.numberOfSeasons} season${t.numberOfSeasons === 1 ? '' : 's'}` : null,
    t.kind === 'tv' && t.numberOfEpisodes ? `${t.numberOfEpisodes} episodes` : null,
    t.kind === 'tv' && t.episodeRuntime ? `~${t.episodeRuntime} min each` : null,
  ].filter(Boolean);

  async function onSave(status?: WatchStatus) {
    setSaving(true);
    const r = await save(t.key, status);
    setSaving(false);
    if (r.ok && !r.queued) toast.success(`Saved “${t.displayTitle}”`, { description: STATUS_LABEL[status ?? 'plan_to_watch'] });
  }

  return (
    <article className="pb-24 lg:pb-0">
      {/* Backdrop: quiet, only when the provider has one. */}
      {t.backdropPath && (
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[340px] overflow-hidden lg:left-[232px]" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${TMDB_IMAGE_BASE}/w1280${t.backdropPath}`} alt="" className="h-full w-full object-cover opacity-[0.16] blur-[1px]" />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-paper/60 to-paper" />
        </div>
      )}

      {d.stale && (
        <ErrorNote className="mb-4" message={`${d.refreshError ?? 'Catalog details could not be refreshed.'} Showing the copy saved earlier; your notes and progress are unaffected.`} />
      )}

      <header className="grid grid-cols-[108px_1fr] gap-4 sm:grid-cols-[180px_1fr] sm:gap-7 lg:grid-cols-[220px_1fr]">
        <div className="relative">
          <Poster path={t.posterPath} title={t.displayTitle} year={t.year} sizes="(max-width: 640px) 108px, 220px" priority className="shadow-lift" />
          {entry && <Stamp className="absolute -right-3 -top-3" />}
        </div>
        <div className="min-w-0 self-end sm:self-center">
          <h1 className="font-display text-[26px] font-medium leading-[1.1] tracking-[-0.015em] [overflow-wrap:anywhere] sm:text-[38px] lg:text-[44px]">{t.displayTitle}</h1>
          {showOriginal && (
            <p className="mt-1 text-[15px] text-muted sm:text-[17px]" lang={t.originalLanguage ?? undefined}>
              {t.originalTitle}
            </p>
          )}
          <p className="num mt-2 text-[14px] text-muted">{meta.join('  ·  ')}</p>
          <div className="mt-3 hidden flex-wrap gap-1.5 sm:flex">
            <Facts t={t} countries={countriesShown} spoken={spoken} industry={industry} />
          </div>
          {entry && (
            <div className="mt-4 hidden items-center gap-4 sm:flex">
              <StatusChip status={entry.status} />
              <RatingBadge value={entry.rating} />
            </div>
          )}
        </div>
      </header>

      <div className="mt-4 flex flex-wrap gap-1.5 sm:hidden">
        <Facts t={t} countries={countriesShown} spoken={spoken} industry={industry} />
      </div>

      <div className="mt-6 grid gap-x-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {/* Synopsis: provider text, rendered as plain text. Not assumed spoiler-free. */}
          {t.tagline && <p className="font-display text-[18px] italic text-muted">{t.tagline}</p>}
          {t.overview ? (
            <p className="mt-2 max-w-prose text-[16px] leading-relaxed">{t.overview}</p>
          ) : (
            <p className="mt-2 text-[15px] text-muted">No synopsis available.</p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-muted">
            {t.externalRating !== null ? (
              <span className="inline-flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5" aria-hidden />
                <span className="num font-semibold text-ink">{t.externalRating.toFixed(1)}</span>
                <span>
                  {t.externalRatingSource} ({(t.externalRatingCount ?? 0).toLocaleString()} votes)
                </span>
              </span>
            ) : (
              <span>No audience score</span>
            )}
            {t.productionStatus && t.kind === 'tv' && <span>{t.productionStatus}</span>}
            {trailers.map((v) => (
              <a
                key={v.key}
                href={v.site === 'YouTube' ? `https://www.youtube.com/watch?v=${v.key}` : `https://vimeo.com/${v.key}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-ink hover:text-accent"
              >
                <Youtube className="h-4 w-4" aria-hidden /> {v.official ? 'Official ' : ''}
                {v.type.toLowerCase()}
              </a>
            ))}
          </div>

          {/* Mobile personal quick area */}
          {entry && !isDesktop && (
            <div className="mt-6 space-y-3 lg:hidden">
              {t.kind === 'tv' && <NextEpisodeButton detail={d} />}
            </div>
          )}

          {entry && (
            <Section id="writing-h" title="Your words">
              <div className="space-y-6">
                <NotesEditor
                  entryId={entry.id}
                  titleKey={t.key}
                  field="review"
                  label="Quick take"
                  placeholder="A line or two you'd tell a friend."
                  initialBody={entry.review}
                  initialVersion={entry.reviewVersion}
                  initialSpoiler={entry.reviewSpoiler}
                  rows={2}
                  maxLength={1000}
                />
                <NotesEditor
                  entryId={entry.id}
                  titleKey={t.key}
                  field="notes"
                  label="Private notes"
                  hint="Longer reactions, favorite scenes, memories. Only you can see these."
                  placeholder="What stayed with you?"
                  initialBody={entry.notes}
                  initialVersion={entry.notesVersion}
                  initialSpoiler={entry.notesSpoiler}
                  rows={6}
                />
                {(entry.episodeNotes?.length ?? 0) > 0 && (
                  <div>
                    <p className="text-[14px] font-semibold">Season and episode notes</p>
                    <ul className="mt-2 space-y-2">
                      {entry.episodeNotes!.map((n) => (
                        <li key={n.id} className="rounded-stub border border-line bg-surface p-3">
                          <p className="text-[12px] font-semibold text-muted">
                            {n.seasonNumber != null ? `Season ${n.seasonNumber}` : 'General'}
                            {n.episodeNumber != null ? `, episode ${n.episodeNumber}` : ''}
                          </p>
                          <div className="mt-1 whitespace-pre-wrap font-display text-[15px]">
                            <Spoiler hidden={n.spoiler && !preferences.revealSpoilers}>{n.body}</Spoiler>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Section>
          )}

          {t.kind === 'tv' && (
            <Section
              id="episodes-h"
              title="Episodes"
              aside={
                entry?.progress && (
                  <span className="num text-[13px] text-muted">
                    {entry.progress.watched}/{entry.progress.aired} aired{entry.progress.cycle > 1 ? ` · rewatch ${entry.progress.cycle - 1}` : ''}
                  </span>
                )
              }
            >
              {!entry && <p className="mb-3 text-[14px] text-muted">Save this series to track episodes.</p>}
              <SeasonsPanel
                titleKey={t.key}
                seasons={d.seasons}
                entryId={entry?.id ?? null}
                progress={entry?.progress ?? null}
                status={entry?.status ?? null}
                episodeGroupCount={t.episodeGroupCount}
                provider={t.provider}
              />
              {entry && entry.progress && entry.progress.specialsTotal > 0 && (
                <label className="mt-3 flex min-h-[40px] items-center gap-2 text-[13px] text-muted">
                  <input
                    type="checkbox"
                    checked={entry.includeSpecials}
                    onChange={(e) => void patch(entry.id, t.key, { includeSpecials: e.target.checked }, { toastMessage: e.target.checked ? 'Specials count toward progress' : 'Specials excluded from progress' })}
                    className="h-4 w-4 accent-[rgb(var(--accent))]"
                  />
                  Count the {entry.progress.specialsTotal} specials toward progress
                </label>
              )}
            </Section>
          )}

          {entry && (
            <Section id="diary-h" title="Diary">
              <DiaryPanel entry={entry} titleKey={t.key} kind={t.kind} />
            </Section>
          )}

          <Section id="cast-h" title={t.isAnimation ? 'Voice cast & crew' : 'Cast & crew'}>
            <CastStrip cast={d.cast} crew={d.crew} isAnimation={t.isAnimation} />
          </Section>

          {d.related.length > 0 && (
            <Section id="related-h" title="If you liked this">
              <p className="-mt-2 mb-3 text-[13px] text-muted">From TMDB recommendations. Synopses aren&apos;t shown here to avoid spoilers.</p>
              <ul className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                {d.related.map((r) => (
                  <li key={r.key} className="w-[112px] shrink-0">
                    <Link href={`/title/${r.key}`} className="group relative block">
                      <Poster path={r.posterPath} title={r.title} year={r.year} sizes="112px" />
                      {r.library && <Stamp className="absolute -right-2 -top-2 scale-[0.8]" />}
                      <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{r.title}</p>
                      <p className="num text-[12px] text-muted">{r.year ?? ''}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section id="watch-h" title="Where to watch">
            <Availability titleKey={t.key} />
          </Section>

          <Section id="details-h" title="Details">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-[14px] sm:grid-cols-2">
              <Detail label="Release">{t.releaseDate ? new Date(`${t.releaseDate}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' }) : 'Unknown'}</Detail>
              {t.kind === 'tv' && <Detail label="Last aired">{t.lastAirDate ? new Date(`${t.lastAirDate}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' }) : 'Unknown'}</Detail>}
              <Detail label="Original language">{t.originalLanguageName ?? 'Unknown'}</Detail>
              <Detail label="Countries">
                {t.countries.length
                  ? `${t.countries.filter((c) => c.role === 'origin').map((c) => c.name).join(', ') || 'Origin unknown'}${
                      t.countries.some((c) => c.role === 'production') ? ` (produced in ${t.countries.filter((c) => c.role === 'production').map((c) => c.name).join(', ')})` : ''
                    }`
                  : 'Unknown'}
              </Detail>
              {t.altTitles.length > 0 && <Detail label="Also known as">{t.altTitles.map((a) => a.title).slice(0, 6).join(' / ')}</Detail>}
              <Detail label="Anime">{t.effectiveIsAnime ? `Yes${entry?.overrideIsAnime != null ? ' (your correction)' : t.animeBasis ? ` (${t.animeBasis})` : ''}` : 'No'}</Detail>
              <Detail label="Source">
                {t.source === 'manual' ? (
                  <span className="flex flex-col items-start gap-2">
                    Added manually by you
                    {entry && <ManualLink entryId={entry.id} title={t.displayTitle} kind={t.kind} />}
                  </span>
                ) : t.source === 'demo' ? (
                  'Demo sample data (not live TMDB)'
                ) : (
                  <span>
                    TMDB
                    {tmdbIdentity && (
                      <a
                        href={`https://www.themoviedb.org/${tmdbIdentity.mediaType}/${tmdbIdentity.externalId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-2 inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                      >
                        View on TMDB <ExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    )}
                  </span>
                )}
              </Detail>
              {t.detailsFetchedAt && t.source !== 'manual' && (
                <Detail label="Catalog data">
                  Updated {new Date(t.detailsFetchedAt).toLocaleDateString()}
                  <button
                    className="ml-2 inline-flex items-center gap-1 font-semibold text-accent hover:underline disabled:opacity-50"
                    disabled={refreshing || !online}
                    onClick={async () => {
                      setRefreshing(true);
                      try {
                        const res = await fetch(`/api/titles/${encodeURIComponent(t.key)}?refresh=1`);
                        if (!res.ok) throw new Error();
                        await q.refetch();
                        toast.success('Catalog details refreshed');
                      } catch {
                        toast.error("Couldn't refresh right now");
                      } finally {
                        setRefreshing(false);
                      }
                    }}
                  >
                    <RefreshCw className={cx('h-3 w-3', refreshing && 'animate-spin')} aria-hidden /> Refresh
                  </button>
                </Detail>
              )}
            </dl>
          </Section>
        </div>

        {/* Desktop personal panel */}
        {isDesktop && <aside className="hidden lg:block" aria-label="Your library controls">
          <div className="sticky top-8 rounded-[14px] border border-line bg-surface/60 p-5">
            {entry ? (
              <>
                {t.kind === 'tv' && (
                  <div className="mb-5">
                    <NextEpisodeButton detail={d} />
                  </div>
                )}
                <PersonalPanel detail={d} />
              </>
            ) : (
              <SaveCard onSave={onSave} saving={saving} />
            )}
          </div>
        </aside>}
      </div>

      {/* Mobile: personal controls below content, and a compact sticky action bar */}
      <div className="mt-10 lg:hidden">
        {entry && !isDesktop && (
          <Section id="mine-h" title="In your library">
            <PersonalPanel detail={d} />
          </Section>
        )}
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-[60px] z-30 border-t border-line bg-paper/95 px-4 py-2.5 backdrop-blur lg:hidden" style={{ bottom: 'calc(60px + env(safe-area-inset-bottom))' }}>
        {entry ? (
          <div className="flex items-center gap-2">
            <Menu.Root>
              <Menu.Trigger className="btn-quiet flex-1 !justify-between">
                <StatusChip status={entry.status} />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content side="top" sideOffset={8} className="anim-in z-50 min-w-[200px] rounded-stub border border-line bg-surface p-1 shadow-pop">
                  {STATUSES.map((s) => (
                    <Menu.Item
                      key={s}
                      onSelect={() => (s === 'completed' ? setCompleteOpen(true) : void patch(entry.id, t.key, { status: s }))}
                      className={cx('flex min-h-[44px] cursor-pointer items-center rounded-md px-3 text-[15px] outline-none data-[highlighted]:bg-accent-soft', s === entry.status && 'font-semibold text-accent')}
                    >
                      {STATUS_LABEL[s]}
                    </Menu.Item>
                  ))}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
            <button className="btn-quiet min-w-[110px]" onClick={() => setRatingOpen(true)} aria-label="Change my rating">
              <RatingBadge value={entry.rating} size="sm" />
            </button>
          </div>
        ) : (
          <button className="btn-primary w-full" onClick={() => onSave()} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} Save to library
          </button>
        )}
      </div>

      {entry && (
        <>
          <Dialog open={ratingOpen} onOpenChange={setRatingOpen} title="Your rating" size="sm">
            <RatingControl
              value={entry.rating}
              onChange={(v) => void patch(entry.id, t.key, { rating: v })}
              onClear={() => {
                void patch(entry.id, t.key, { rating: null });
                setRatingOpen(false);
              }}
            />
            <button className="btn-primary mt-5 w-full" onClick={() => setRatingOpen(false)}>
              Done
            </button>
          </Dialog>
          <CompleteDialog open={completeOpen} onOpenChange={setCompleteOpen} entry={entry} titleKey={t.key} />
        </>
      )}
    </article>
  );
}

function Facts({ t, countries, spoken, industry }: { t: { genres: { id: string; name: string }[]; effectiveIsAnime: boolean; isAnimation: boolean; originalLanguageName: string | null }; countries: { code: string; name: string }[]; spoken: { code: string; name: string }[]; industry: string | null }) {
  const pill = 'inline-flex h-7 items-center rounded-full border border-line bg-surface/80 px-2.5 text-[12px] font-medium text-muted';
  return (
    <>
      {countries.length ? countries.map((c) => <span key={c.code} className={pill}>{c.name}</span>) : <span className={pill}>Country unknown</span>}
      {t.originalLanguageName ? <span className={pill}>{t.originalLanguageName}</span> : <span className={pill}>Language unknown</span>}
      {industry && <span className={pill}>{industry}</span>}
      {t.effectiveIsAnime && <span className={cx(pill, '!border-accent/40 !text-accent')}>Anime</span>}
      {t.genres.map((g) => (
        <span key={g.id} className={pill}>
          {g.name}
        </span>
      ))}
      {spoken.length > 0 && <span className={pill}>Also in {spoken.map((l) => l.name).join(', ')}</span>}
    </>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] font-semibold text-muted">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function SaveCard({ onSave, saving }: { onSave: (s?: WatchStatus) => void; saving: boolean }) {
  return (
    <div>
      <p className="font-display text-[20px] font-medium">Keep this one?</p>
      <p className="mt-1 text-[14px] text-muted">Save it now. Rating, notes, and status can come later.</p>
      <button className="btn-primary mt-4 w-full" onClick={() => onSave()} disabled={saving}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} Save to Plan to watch
      </button>
      <div className="perf my-5" />
      <p className="mb-2 text-[12px] font-semibold text-muted">Or save as</p>
      <div className="grid grid-cols-2 gap-1.5">
        {(['watching', 'completed', 'on_hold', 'dropped'] as WatchStatus[]).map((s) => (
          <button key={s} className="chip justify-center" onClick={() => onSave(s)} disabled={saving}>
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>
    </div>
  );
}

function TitleSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading title">
      <div className="grid grid-cols-[108px_1fr] gap-4 sm:grid-cols-[180px_1fr] sm:gap-7 lg:grid-cols-[220px_1fr]">
        <div className="skeleton aspect-[2/3] w-full rounded-poster" />
        <div className="self-center">
          <div className="skeleton h-9 w-3/4" />
          <div className="skeleton mt-3 h-4 w-1/3" />
          <div className="skeleton mt-3 h-4 w-1/2" />
        </div>
      </div>
      <div className="mt-8 space-y-2">
        <div className="skeleton h-4 w-full max-w-prose" />
        <div className="skeleton h-4 w-11/12 max-w-prose" />
        <div className="skeleton h-4 w-2/3 max-w-prose" />
      </div>
    </div>
  );
}
