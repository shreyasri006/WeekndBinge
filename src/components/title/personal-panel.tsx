'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import * as Popover from '@radix-ui/react-popover';
import { toast } from 'sonner';
import { Heart, Plus, Tag, FolderPlus, Trash2, X, Check, CalendarDays, SlidersHorizontal, Loader2, PlayCircle } from 'lucide-react';
import { STATUSES, STATUS_LABEL, STATUS_SHORT, type WatchStatus } from '@/lib/config';
import { api } from '@/lib/client/api';
import { useCollections, useEntryPatch, useInvalidateLibrary, useTags, type Entry, type TitleDetail } from '@/lib/client/hooks';
import { useSession } from '../providers';
import { RatingControl } from '../rating-control';
import { Dialog, RatingBadge, cx } from '../ui';
import { countryName } from '@/lib/classification';

export function PersonalPanel({ detail, onOpenRating }: { detail: TitleDetail; onOpenRating?: () => void }) {
  const entry = detail.entry!;
  const t = detail.title;
  const patch = useEntryPatch();
  const [completeOpen, setCompleteOpen] = useState(false);

  return (
    <div className="space-y-5">
      <div>
        <p className="label">Status</p>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Watch status">
          {STATUSES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={entry.status === s}
              className={cx(
                'min-h-[44px] rounded-stub border px-2 text-[13px] font-semibold transition-colors',
                entry.status === s ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:border-ink/30 hover:text-ink',
              )}
              onClick={() => {
                if (s === entry.status) return;
                if (s === 'completed') setCompleteOpen(true);
                else void patch(entry.id, t.key, { status: s });
              }}
            >
              <span aria-hidden>{STATUS_SHORT[s]}</span>
              <span className="sr-only">{STATUS_LABEL[s]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-stub border border-line bg-surface p-4">
        <RatingControl
          value={entry.rating}
          onChange={(v) => void patch(entry.id, t.key, { rating: v })}
          onClear={() => void patch(entry.id, t.key, { rating: null })}
          label="My rating"
        />
      </div>

      <button
        className={cx('btn-quiet w-full', entry.favorite && '!border-accent !bg-accent-soft !text-accent')}
        aria-pressed={entry.favorite}
        onClick={() => void patch(entry.id, t.key, { favorite: !entry.favorite })}
      >
        <Heart className={cx('h-4 w-4', entry.favorite && 'fill-current')} aria-hidden />
        {entry.favorite ? 'Favorite' : 'Add to favorites'}
      </button>

      <TagEditor entry={entry} titleKey={t.key} />
      <CollectionPicker entry={entry} titleKey={t.key} />
      <DatesEditor entry={entry} titleKey={t.key} />
      <ClassificationEditor detail={detail} />
      <RemoveButton entry={entry} title={t.displayTitle} titleKey={t.key} />

      <CompleteDialog open={completeOpen} onOpenChange={setCompleteOpen} entry={entry} titleKey={t.key} />
      {onOpenRating && null}
    </div>
  );
}

export function CompleteDialog({ open, onOpenChange, entry, titleKey }: { open: boolean; onOpenChange: (o: boolean) => void; entry: Entry; titleKey: string }) {
  const patch = useEntryPatch();
  const [date, setDate] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Mark as completed"
      size="sm"
      description="When did you finish? Leave it blank if you don't remember; we won't guess a date."
      footer={
        <>
          <button className="btn-ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              void patch(entry.id, titleKey, { status: 'completed', ...(date ? { completedOn: date } : {}) });
              onOpenChange(false);
              setDate('');
            }}
          >
            Mark completed
          </button>
        </>
      }
    >
      <label className="label" htmlFor="completed-on">
        Finished on (optional)
      </label>
      <input id="completed-on" type="date" className="field" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} />
      <div className="mt-2 flex gap-2">
        <button className="chip" onClick={() => setDate(new Date().toISOString().slice(0, 10))}>
          Today
        </button>
        <button className="chip" onClick={() => setDate('')}>
          Don&apos;t remember
        </button>
      </div>
    </Dialog>
  );
}

function TagEditor({ entry, titleKey }: { entry: Entry; titleKey: string }) {
  const { write } = useSession();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const tagsQ = useTags();
  const [value, setValue] = useState('');
  const current = entry.tags ?? [];

  async function setTags(names: string[]) {
    const r = await write({ url: `/api/library/${entry.id}/tags`, method: 'PUT', body: { names }, label: 'Tags', coalesceKey: `tags:${entry.id}` });
    if (r.ok) {
      void qc.invalidateQueries({ queryKey: ['title', titleKey] });
      void qc.invalidateQueries({ queryKey: ['tags'] });
      invalidate();
    }
  }
  const suggestions = (tagsQ.data?.tags ?? [])
    .filter((t) => !current.some((c) => c.id === t.id))
    .filter((t) => !value || t.name.toLowerCase().includes(value.toLowerCase()))
    .slice(0, 6);

  return (
    <div>
      <p className="label flex items-center gap-1.5">
        <Tag className="h-3.5 w-3.5" aria-hidden /> Tags
      </p>
      <div className="flex flex-wrap gap-1.5">
        {current.map((t) => (
          <span key={t.id} className="inline-flex h-8 items-center gap-1 rounded-full bg-sunken pl-3 pr-1 text-[13px] font-medium">
            {t.name}
            <button className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-line hover:text-ink" aria-label={`Remove tag ${t.name}`} onClick={() => setTags(current.filter((c) => c.id !== t.id).map((c) => c.name))}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          void setTags([...current.map((c) => c.name), value.trim()]);
          setValue('');
        }}
      >
        <label htmlFor={`tag-${entry.id}`} className="sr-only">
          Add a tag
        </label>
        <input id={`tag-${entry.id}`} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Add a tag, e.g. comfort, with-mom" className="field !py-2" maxLength={60} />
        <button className="btn-quiet !px-3" aria-label="Add tag" disabled={!value.trim()}>
          <Plus className="h-4 w-4" />
        </button>
      </form>
      {suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button key={s.id} className="chip !min-h-[32px] !text-[12px]" onClick={() => setTags([...current.map((c) => c.name), s.name])}>
              + {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CollectionPicker({ entry, titleKey }: { entry: Entry; titleKey: string }) {
  const { write } = useSession();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const cols = useCollections();
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const selected = new Set((entry.collections ?? []).map((c) => c.id));

  async function save(ids: string[]) {
    const r = await write({ url: `/api/library/${entry.id}/collections`, method: 'PUT', body: { ids }, label: 'Collections', coalesceKey: `cols:${entry.id}`, offline: true });
    if (r.ok) {
      void qc.invalidateQueries({ queryKey: ['title', titleKey] });
      invalidate();
    }
  }

  return (
    <div>
      <p className="label flex items-center gap-1.5">
        <FolderPlus className="h-3.5 w-3.5" aria-hidden /> Collections
      </p>
      <div className="flex flex-wrap gap-1.5">
        {(entry.collections ?? []).map((c) => (
          <span key={c.id} className="inline-flex h-8 items-center rounded-full border border-accent/40 bg-accent-soft px-3 text-[13px] font-medium text-accent">
            {c.name}
          </span>
        ))}
        <Popover.Root>
          <Popover.Trigger className="chip !min-h-[32px]">
            <Plus className="h-3.5 w-3.5" aria-hidden /> {selected.size ? 'Edit' : 'Add to collection'}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content align="start" sideOffset={6} className="anim-in z-50 w-[280px] rounded-stub border border-line bg-surface p-2 shadow-pop">
              <div className="max-h-[240px] overflow-y-auto">
                {(cols.data?.collections ?? []).length === 0 && <p className="px-2 py-2 text-[13px] text-muted">No collections yet. Name your first one below.</p>}
                {(cols.data?.collections ?? []).map((c) => {
                  const on = selected.has(c.id);
                  return (
                    <button
                      key={c.id}
                      role="menuitemcheckbox"
                      aria-checked={on}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-md px-2 text-left text-[14px] hover:bg-sunken"
                      onClick={() => save(on ? [...selected].filter((x) => x !== c.id) : [...selected, c.id])}
                    >
                      <span className={cx('flex h-5 w-5 items-center justify-center rounded border', on ? 'border-accent bg-accent text-accent-ink' : 'border-line')}>{on && <Check className="h-3.5 w-3.5" />}</span>
                      <span className="flex-1 truncate">{c.name}</span>
                      <span className="num text-[12px] text-faint">{c.count}</span>
                    </button>
                  );
                })}
              </div>
              <form
                className="mt-2 flex gap-2 border-t border-line pt-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newName.trim()) return;
                  setBusy(true);
                  try {
                    const r = await api<{ id: string }>('/api/collections', { method: 'POST', body: { name: newName.trim() } });
                    await save([...selected, r.id]);
                    void qc.invalidateQueries({ queryKey: ['collections'] });
                    setNewName('');
                  } catch (err) {
                    toast.error((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New collection" className="field !py-1.5 !text-[14px]" aria-label="New collection name" maxLength={80} />
                <button className="btn-primary !min-h-[38px] !px-3" disabled={busy || !newName.trim()} aria-label="Create collection">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                </button>
              </form>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </div>
  );
}

function DatesEditor({ entry, titleKey }: { entry: Entry; titleKey: string }) {
  const patch = useEntryPatch();
  return (
    <details className="group rounded-stub border border-line bg-surface">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3 text-[14px] font-semibold">
        <CalendarDays className="h-4 w-4 text-muted" aria-hidden /> Dates
        <span className="ml-auto text-[12px] font-normal text-muted">
          Added {new Date(entry.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
        </span>
      </summary>
      <div className="grid grid-cols-2 gap-3 border-t border-line p-3">
        <div>
          <label className="label" htmlFor="started-on">
            Started
          </label>
          <input
            id="started-on"
            type="date"
            className="field !py-2"
            defaultValue={entry.startedOn ?? ''}
            onBlur={(e) => e.target.value !== (entry.startedOn ?? '') && void patch(entry.id, titleKey, { startedOn: e.target.value || null }, { toastMessage: 'Start date saved' })}
          />
        </div>
        <div>
          <label className="label" htmlFor="completed-on-field">
            Completed
          </label>
          <input
            id="completed-on-field"
            type="date"
            className="field !py-2"
            defaultValue={entry.completedOn ?? ''}
            onBlur={(e) => e.target.value !== (entry.completedOn ?? '') && void patch(entry.id, titleKey, { completedOn: e.target.value || null }, { toastMessage: 'Completion date saved' })}
          />
        </div>
        <p className="col-span-2 text-[12px] text-muted">Both are optional. Blank means you didn&apos;t say, and we never fill in a date for you.</p>
      </div>
    </details>
  );
}

function ClassificationEditor({ detail }: { detail: TitleDetail }) {
  const entry = detail.entry!;
  const t = detail.title;
  const patch = useEntryPatch();
  const [countries, setCountries] = useState((entry.overrideCountries ?? []).join(', '));
  const providerCountries = t.countries.filter((c) => c.role === 'origin').map((c) => c.code);
  return (
    <details className="rounded-stub border border-line bg-surface">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3 text-[14px] font-semibold">
        <SlidersHorizontal className="h-4 w-4 text-muted" aria-hidden /> Classification
        {(entry.overrideIsAnime !== null || entry.overrideCountries) && <span className="ml-auto text-[12px] font-semibold text-accent">Corrected by you</span>}
      </summary>
      <div className="space-y-3 border-t border-line p-3 text-[14px]">
        <p className="text-[13px] text-muted">
          Corrections apply to your library only. The shared catalog data stays as {detail.title.source === 'manual' ? 'you entered it' : 'the provider sent it'}.
        </p>
        <div>
          <p className="font-semibold">Anime</p>
          <p className="text-[13px] text-muted">
            Catalog says: {t.isAnime ? `yes (${t.animeBasis})` : 'no'}
          </p>
          <div className="mt-2 flex gap-1.5" role="radiogroup" aria-label="Anime correction">
            {[
              { v: null, l: 'Use catalog' },
              { v: true, l: 'Anime' },
              { v: false, l: 'Not anime' },
            ].map((o) => (
              <button key={String(o.v)} role="radio" aria-checked={entry.overrideIsAnime === o.v} className="chip !min-h-[34px]" data-active={entry.overrideIsAnime === o.v} onClick={() => void patch(entry.id, t.key, { overrideIsAnime: o.v }, { toastMessage: 'Classification saved' })}>
                {o.l}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="font-semibold">Countries</p>
          <p className="text-[13px] text-muted">Catalog says: {providerCountries.length ? providerCountries.map(countryName).join(', ') : 'unknown'}</p>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const codes = countries.split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{2}$/.test(s));
              void patch(entry.id, t.key, { overrideCountries: codes.length ? codes : null }, { toastMessage: codes.length ? 'Countries corrected' : 'Using catalog countries' });
            }}
          >
            <label htmlFor="override-countries" className="sr-only">
              Country codes
            </label>
            <input id="override-countries" value={countries} onChange={(e) => setCountries(e.target.value)} placeholder="Two-letter codes, e.g. KR, US" className="field !py-2" />
            <button className="btn-quiet !px-3">Save</button>
          </form>
          <p className="mt-1 text-[12px] text-faint">Leave blank to use the catalog&apos;s countries.</p>
        </div>
      </div>
    </details>
  );
}

function RemoveButton({ entry, title, titleKey }: { entry: Entry; title: string; titleKey: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const router = useRouter();
  const sessions = entry.sessions?.length ?? 0;
  const hasWriting = Boolean(entry.notes.trim() || entry.review.trim() || (entry.episodeNotes?.length ?? 0));

  async function remove() {
    setBusy(true);
    try {
      const { snapshot } = await api<{ snapshot: unknown }>(`/api/library/${entry.id}`, { method: 'DELETE' });
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['title', titleKey] });
      invalidate();
      toast(`Removed “${title}”`, {
        duration: 10000,
        action: {
          label: 'Undo',
          onClick: async () => {
            try {
              await api('/api/library/restore', { method: 'POST', body: { snapshot } });
              void qc.invalidateQueries({ queryKey: ['title', titleKey] });
              invalidate();
              toast.success('Restored with your notes and history');
            } catch {
              toast.error("Couldn't restore. Your export files still have it.");
            }
          },
        },
      });
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="flex min-h-[44px] items-center gap-2 text-[13px] font-semibold text-muted hover:text-danger" onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4" aria-hidden /> Remove from library
      </button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={`Remove “${title}”?`}
        size="sm"
        description={
          hasWriting || sessions || entry.rating !== null
            ? `This also deletes your${entry.rating !== null ? ' rating,' : ''}${hasWriting ? ' notes and review,' : ''}${sessions ? ` ${sessions} diary entr${sessions === 1 ? 'y' : 'ies'},` : ''} and episode progress. You can undo right after.`
            : 'You can undo right after.'
        }
        footer={
          <>
            <button className="btn-ghost" onClick={() => setOpen(false)}>
              Keep it
            </button>
            <button className="btn-danger" onClick={remove} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Remove
            </button>
          </>
        }
      />
    </>
  );
}

export function NextEpisodeButton({ detail }: { detail: TitleDetail }) {
  const { write } = useSession();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();
  const [busy, setBusy] = useState(false);
  const p = detail.entry?.progress;
  if (!detail.entry || !p) return null;
  if (!p.next) {
    return (
      <p className="text-[13px] text-muted">
        {p.allAiredWatched ? 'All aired episodes watched.' : p.aired === 0 ? 'No aired episodes yet.' : ''}
        {p.nextUpcoming?.airDate && ` Next: S${p.nextUpcoming.seasonNumber} E${p.nextUpcoming.episodeNumber} on ${new Date(`${p.nextUpcoming.airDate}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}.`}
      </p>
    );
  }
  const next = p.next;
  return (
    <button
      className="btn-primary w-full justify-between"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await write({ url: `/api/library/${detail.entry!.id}/progress`, method: 'POST', body: { episodeIds: [next.id], watched: true }, label: `S${next.seasonNumber} E${next.episodeNumber}` });
        setBusy(false);
        if (r.ok) {
          if (!r.queued) toast.success(`Watched S${next.seasonNumber} E${next.episodeNumber}`);
          void qc.invalidateQueries({ queryKey: ['title', detail.title.key] });
          void qc.invalidateQueries({ queryKey: ['season', detail.title.key] });
          invalidate();
        }
      }}
    >
      <span className="flex items-center gap-2">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PlayCircle className="h-4 w-4" aria-hidden />}
        Watched S{next.seasonNumber} E{next.episodeNumber}
      </span>
      <span className="num text-[12px] opacity-80">
        {p.watched}/{p.aired}
      </span>
    </button>
  );
}

export function RatingSummary({ entry }: { entry: Entry }) {
  return <RatingBadge value={entry.rating} size="lg" />;
}

export function statusLabel(s: WatchStatus) {
  return STATUS_LABEL[s];
}
