'use client';

import Link from 'next/link';
import { useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { MoreHorizontal, Heart, Star, PencilLine, ListChecks, Check, NotebookText, Search } from 'lucide-react';
import { STATUSES, STATUS_LABEL, type WatchStatus } from '@/lib/config';
import { useEntryPatch } from '@/lib/client/hooks';
import { useSession } from '../providers';
import { Dialog, FavoriteMark, Poster, RatingBadge, StatusChip, cx, kindLabel } from '../ui';
import { RatingControl } from '../rating-control';
import type { LibraryItem } from '@/server/library';
import { countryName } from '@/lib/classification';

const MATCH_LABEL: Record<LibraryItem['matched'][number], string> = {
  title: 'title',
  notes: 'your notes',
  review: 'your quick take',
  tag: 'a tag',
  episode_notes: 'an episode note',
  diary: 'your diary',
};

function MatchLabel({ item }: { item: LibraryItem }) {
  const personal = item.matched.filter((m) => m !== 'title');
  if (!personal.length) return null;
  return (
    <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-accent">
      <Search className="h-3 w-3" aria-hidden /> Matched {personal.map((m) => MATCH_LABEL[m]).join(', ')}
    </p>
  );
}

function NoteExcerpt({ item, lines = 2 }: { item: LibraryItem; lines?: 2 | 3 }) {
  const { preferences } = useSession();
  const text = item.matchSnippet ?? item.notesExcerpt ?? item.reviewExcerpt;
  if (!text) return null;
  const spoiler = !item.matchSnippet && ((item.notesExcerpt && item.notesSpoiler) || (!item.notesExcerpt && item.reviewSpoiler)) && !preferences.revealSpoilers;
  if (spoiler) return <p className="mt-1.5 text-[12px] italic text-faint">Note hidden: contains spoilers</p>;
  return <p className={cx('mt-1.5 font-display text-[14px] italic leading-snug text-muted', lines === 2 ? 'line-clamp-2' : 'line-clamp-3')}>{text}</p>;
}

export function QuickActions({ item, onRate }: { item: LibraryItem; onRate: () => void }) {
  const patch = useEntryPatch();
  return (
    <Menu.Root>
      <Menu.Trigger className="icon-btn !h-9 !w-9" aria-label={`Actions for ${item.title}`}>
        <MoreHorizontal className="h-5 w-5" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className="anim-in z-50 min-w-[200px] rounded-stub border border-line bg-surface p-1 shadow-pop">
          <Menu.Item onSelect={onRate} className={itemCls}>
            <Star className="h-4 w-4" aria-hidden /> {item.rating === null ? 'Rate' : 'Change rating'}
          </Menu.Item>
          <Menu.Sub>
            <Menu.SubTrigger className={itemCls}>
              <ListChecks className="h-4 w-4" aria-hidden /> Status
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={4} className="anim-in z-50 min-w-[180px] rounded-stub border border-line bg-surface p-1 shadow-pop">
                {STATUSES.map((s) => (
                  <Menu.Item key={s} onSelect={() => void patch(item.entryId, item.key, { status: s })} className={itemCls}>
                    <span className="w-4">{s === item.status && <Check className="h-4 w-4 text-accent" aria-hidden />}</span>
                    {STATUS_LABEL[s]}
                  </Menu.Item>
                ))}
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Item onSelect={() => void patch(item.entryId, item.key, { favorite: !item.favorite })} className={itemCls}>
            <Heart className={cx('h-4 w-4', item.favorite && 'fill-accent text-accent')} aria-hidden /> {item.favorite ? 'Remove favorite' : 'Favorite'}
          </Menu.Item>
          <Menu.Item asChild className={itemCls}>
            <Link href={`/title/${item.key}#writing-h`}>
              <PencilLine className="h-4 w-4" aria-hidden /> Edit notes
            </Link>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

const itemCls = 'flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-md px-3 text-[14px] outline-none data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent';

export function QuickRateDialog({ item, open, onOpenChange }: { item: LibraryItem | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const patch = useEntryPatch();
  const [value, setValue] = useState<number | null>(item?.rating ?? null);
  if (!item) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={item.title} description="Your rating" size="sm">
      <RatingControl
        value={value}
        onChange={(v) => {
          setValue(v);
          void patch(item.entryId, item.key, { rating: v });
        }}
        onClear={() => {
          setValue(null);
          void patch(item.entryId, item.key, { rating: null });
        }}
      />
      <button className="btn-primary mt-5 w-full" onClick={() => onOpenChange(false)}>
        Done
      </button>
    </Dialog>
  );
}

function SelectBox({ selected, onToggle, title }: { selected: boolean; onToggle: () => void; title: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-label={`Select ${title}`}
      onClick={onToggle}
      className={cx('flex h-8 w-8 items-center justify-center rounded-full border-2 shadow-lift', selected ? 'border-accent bg-accent text-accent-ink' : 'border-white/90 bg-black/30 text-transparent')}
    >
      <Check className="h-4 w-4" strokeWidth={3} />
    </button>
  );
}

/** Poster card with a ticket-stub footer: rating, status, and favorite live below the tear line. */
export function LibraryCard({
  item,
  compact,
  selecting,
  selected,
  onToggle,
  onRate,
}: {
  item: LibraryItem;
  compact: boolean;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onRate: () => void;
}) {
  return (
    <li className={cx('group relative flex flex-col overflow-hidden rounded-stub border bg-surface transition-shadow', selected ? 'border-accent ring-2 ring-accent/30' : 'border-line hover:shadow-lift')}>
      <Link href={`/title/${item.key}`} className="block p-2 pb-0" onClick={(e) => { if (selecting) { e.preventDefault(); onToggle(); } }}>
        <Poster path={item.posterPath} title={item.title} year={item.year} sizes="(max-width: 640px) 44vw, 180px" />
      </Link>
      {selecting && (
        <div className="absolute left-3 top-3">
          <SelectBox selected={selected} onToggle={onToggle} title={item.title} />
        </div>
      )}
      <div className="flex flex-1 flex-col px-3 pb-2 pt-2.5">
        <Link href={`/title/${item.key}`} className="min-w-0" onClick={(e) => { if (selecting) { e.preventDefault(); onToggle(); } }}>
          <h3 className="line-clamp-2 text-[14px] font-semibold leading-snug [overflow-wrap:anywhere] hover:text-accent">{item.title}</h3>
          <p className="num mt-0.5 text-[12px] text-muted">
            {item.year ?? 'Year unknown'} · {kindLabel(item.kind)}
            {item.progress && item.progress.aired > 0 ? ` · ${item.progress.watched}/${item.progress.aired}` : ''}
          </p>
        </Link>
        <MatchLabel item={item} />
        {!compact && <NoteExcerpt item={item} />}
      </div>
      <div className="perf mx-0" aria-hidden />
      <div className="flex items-center gap-2 px-3 py-1.5">
        <button onClick={onRate} className="-ml-1 flex min-h-[36px] items-center rounded-md px-1 hover:bg-sunken" aria-label={item.rating === null ? `Rate ${item.title}` : `Change rating for ${item.title}`}>
          <RatingBadge value={item.rating} size="sm" />
        </button>
        <StatusChip status={item.status} short className="min-w-0 truncate" />
        <FavoriteMark on={item.favorite} className="shrink-0" />
        <div className="ml-auto -mr-2">{!selecting && <QuickActions item={item} onRate={onRate} />}</div>
      </div>
    </li>
  );
}

export function LibraryRow({
  item,
  selecting,
  selected,
  onToggle,
  onRate,
}: {
  item: LibraryItem;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onRate: () => void;
}) {
  return (
    <li className={cx('flex items-start gap-3 py-3 sm:gap-4', selected && 'bg-accent-soft/50')}>
      {selecting && (
        <div className="pt-6">
          <SelectBox selected={selected} onToggle={onToggle} title={item.title} />
        </div>
      )}
      <Link href={`/title/${item.key}`} className="w-12 shrink-0 sm:w-14" tabIndex={-1} aria-hidden>
        <Poster path={item.posterPath} title={item.title} year={item.year} sizes="56px" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <Link href={`/title/${item.key}`} className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold leading-snug [overflow-wrap:anywhere] hover:text-accent">
              {item.title} <span className="num font-normal text-muted">{item.year ?? ''}</span>
            </h3>
            {item.originalTitle && item.originalTitle !== item.title && <p className="truncate text-[13px] text-muted">{item.originalTitle}</p>}
          </Link>
          <FavoriteMark on={item.favorite} className="mt-1 shrink-0" />
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted">
          <StatusChip status={item.status as WatchStatus} />
          <span>{kindLabel(item.kind)}</span>
          {item.countries.length > 0 && <span>{item.countries.slice(0, 2).map(countryName).join(', ')}</span>}
          {item.isAnime && <span className="font-semibold text-accent">Anime</span>}
          {item.progress && item.progress.aired > 0 && (
            <span className="num">
              {item.progress.watched}/{item.progress.aired} episodes
            </span>
          )}
          {item.tags.slice(0, 3).map((t) => (
            <span key={t.id} className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink">
              {t.name}
            </span>
          ))}
        </p>
        <MatchLabel item={item} />
        <NoteExcerpt item={item} />
        {!item.notesExcerpt && !item.reviewExcerpt && !item.matchSnippet && (
          <Link href={`/title/${item.key}#writing-h`} className="mt-1 inline-flex min-h-[28px] items-center gap-1 text-[12px] font-semibold text-faint hover:text-accent">
            <NotebookText className="h-3.5 w-3.5" aria-hidden /> Add a note
          </Link>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <button onClick={onRate} className="flex min-h-[40px] min-w-[56px] items-center justify-end rounded-md px-1 hover:bg-sunken" aria-label={item.rating === null ? `Rate ${item.title}` : `Change rating for ${item.title}`}>
          <RatingBadge value={item.rating} size={item.rating === null ? 'sm' : 'md'} />
        </button>
        {!selecting && <QuickActions item={item} onRate={onRate} />}
      </div>
    </li>
  );
}
