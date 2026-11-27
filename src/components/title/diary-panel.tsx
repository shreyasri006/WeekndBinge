'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, RotateCcw, Pencil, Trash2 } from 'lucide-react';
import { useSession } from '../providers';
import { Dialog, RatingBadge, Spoiler } from '../ui';
import { RatingControl } from '../rating-control';
import { useInvalidateLibrary, type Entry } from '@/lib/client/hooks';
import type { SessionRow } from '@/server/progress';

function stampDate(d: string | null) {
  if (!d) return null;
  const dt = new Date(`${d}T12:00:00`);
  return {
    day: dt.toLocaleDateString(undefined, { day: '2-digit' }),
    month: dt.toLocaleDateString(undefined, { month: 'short' }),
    year: dt.getFullYear(),
  };
}

/** The watch diary for one title. Each viewing is its own record; rewatches never overwrite. */
export function DiaryPanel({ entry, titleKey, kind }: { entry: Entry; titleKey: string; kind: 'movie' | 'tv' }) {
  const sessions = entry.sessions ?? [];
  const [editing, setEditing] = useState<SessionRow | 'new' | null>(null);
  const [rewatchOpen, setRewatchOpen] = useState(false);
  const { write, preferences } = useSession();
  const qc = useQueryClient();
  const invalidate = useInvalidateLibrary();

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['title', titleKey] });
    void qc.invalidateQueries({ queryKey: ['diary'] });
    invalidate();
  };

  return (
    <div>
      {sessions.length === 0 ? (
        <p className="text-[14px] text-muted">
          No viewings logged yet. {kind === 'movie' ? 'Log when you watched it, or mark it completed.' : 'Finishing a series or logging a viewing adds it here.'}
        </p>
      ) : (
        <ol className="space-y-3">
          {sessions.map((s) => {
            const d = stampDate(s.finishedOn);
            return (
              <li key={s.id} className="flex gap-4 rounded-stub border border-line bg-surface p-3">
                <div className="flex w-[58px] shrink-0 flex-col items-center justify-center rounded-md border border-dashed border-accent/50 py-1.5 text-accent" aria-hidden={!d}>
                  {d ? (
                    <>
                      <span className="num font-display text-[22px] font-medium leading-none">{d.day}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wide">{d.month}</span>
                      <span className="num text-[11px]">{d.year}</span>
                    </>
                  ) : (
                    <span className="px-1 text-center text-[10px] font-semibold leading-tight">Date unknown</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-[14px] font-semibold">{s.isRewatch ? `Rewatch${s.cycle > 2 ? ` #${s.cycle - 1}` : ''}` : 'First watch'}</span>
                    {s.rating !== null && <RatingBadge value={s.rating} size="sm" />}
                    {kind === 'tv' && <span className="num text-[12px] text-muted">{s.episodesWatched} episodes</span>}
                    {!s.finishedOn && s.startedOn && <span className="text-[12px] text-muted">Started {new Date(`${s.startedOn}T12:00:00`).toLocaleDateString()}</span>}
                  </div>
                  {s.note && (
                    <div className="mt-1.5 whitespace-pre-wrap font-display text-[15px] leading-relaxed text-ink">
                      <Spoiler hidden={s.noteSpoiler && !preferences.revealSpoilers}>{s.note}</Spoiler>
                    </div>
                  )}
                </div>
                <div className="flex flex-col">
                  <button className="icon-btn !h-9 !w-9" aria-label="Edit this viewing" onClick={() => setEditing(s)}>
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    className="icon-btn !h-9 !w-9 hover:!text-danger"
                    aria-label="Delete this viewing"
                    onClick={async () => {
                      if (!window.confirm('Delete this diary entry? Episode progress stays as it is.')) return;
                      const r = await write({ url: `/api/library/${entry.id}/sessions/${s.id}`, method: 'DELETE', label: 'Delete viewing' });
                      if (r.ok) refresh();
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-quiet" onClick={() => setEditing('new')}>
          <Plus className="h-4 w-4" aria-hidden /> Log a viewing
        </button>
        {(entry.status === 'completed' || sessions.length > 0) && (
          <button className="btn-ghost" onClick={() => setRewatchOpen(true)}>
            <RotateCcw className="h-4 w-4" aria-hidden /> Start a rewatch
          </button>
        )}
      </div>

      <SessionDialog
        key={editing === 'new' ? 'new' : editing?.id ?? 'none'}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        session={editing === 'new' ? null : editing}
        onSave={async (body) => {
          const r = await write({ url: `/api/library/${entry.id}/sessions`, method: 'POST', body, label: 'Diary entry', coalesceKey: `session:${body.id}` });
          if (r.ok) {
            setEditing(null);
            if (!r.queued) toast.success('Diary updated');
            refresh();
          }
        }}
      />

      <Dialog
        open={rewatchOpen}
        onOpenChange={setRewatchOpen}
        title="Start a rewatch?"
        size="sm"
        description={
          kind === 'tv'
            ? 'Your earlier viewing and its episode history stay in the diary. Episode progress starts fresh for this rewatch, and the status becomes Watching.'
            : 'Your earlier viewing stays in the diary. A new diary entry starts for this rewatch.'
        }
        footer={
          <>
            <button className="btn-ghost" onClick={() => setRewatchOpen(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={async () => {
                const r = await write({ url: `/api/library/${entry.id}/rewatch`, method: 'POST', body: { sessionId: crypto.randomUUID(), startedOn: new Date().toISOString().slice(0, 10) }, label: 'Start rewatch' });
                setRewatchOpen(false);
                if (r.ok) {
                  if (!r.queued) toast.success('Rewatch started');
                  refresh();
                  void qc.invalidateQueries({ queryKey: ['season', titleKey] });
                }
              }}
            >
              Start rewatch
            </button>
          </>
        }
      />
    </div>
  );
}

function SessionDialog({
  open,
  onOpenChange,
  session,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  session: SessionRow | null;
  onSave: (body: { id: string; startedOn: string | null; finishedOn: string | null; rating: number | null; note: string; noteSpoiler: boolean }) => Promise<void>;
}) {
  const [finishedOn, setFinishedOn] = useState(session?.finishedOn ?? '');
  const [startedOn, setStartedOn] = useState(session?.startedOn ?? '');
  const [rating, setRating] = useState<number | null>(session?.rating ?? null);
  const [note, setNote] = useState(session?.note ?? '');
  const [spoiler, setSpoiler] = useState(session?.noteSpoiler ?? false);
  const [id] = useState(session?.id ?? crypto.randomUUID());
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={session ? 'Edit viewing' : 'Log a viewing'}
      description="Dates are optional. Leave them blank if you don't remember."
      footer={
        <>
          <button className="btn-ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button className="btn-primary" onClick={() => onSave({ id, startedOn: startedOn || null, finishedOn: finishedOn || null, rating, note, noteSpoiler: spoiler })}>
            Save to diary
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="s-start">
            Started
          </label>
          <input id="s-start" type="date" className="field" value={startedOn} onChange={(e) => setStartedOn(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-end">
            Finished
          </label>
          <input id="s-end" type="date" className="field" value={finishedOn} onChange={(e) => setFinishedOn(e.target.value)} />
        </div>
      </div>
      <div className="mt-4 rounded-stub border border-line p-3">
        <RatingControl value={rating} onChange={setRating} onClear={() => setRating(null)} label="Rating for this viewing (optional)" compact />
        <p className="mt-1 text-[12px] text-faint">Separate from your overall rating for the title.</p>
      </div>
      <label className="label mt-4" htmlFor="s-note">
        Thoughts on this viewing
      </label>
      <textarea id="s-note" rows={4} className="field font-display text-[16px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who you watched with, what stood out this time…" />
      <label className="mt-2 flex min-h-[36px] items-center gap-2 text-[13px] text-muted">
        <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" /> Contains spoilers
      </label>
    </Dialog>
  );
}
