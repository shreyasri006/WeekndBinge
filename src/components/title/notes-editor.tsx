'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, CloudOff, Loader2, AlertTriangle, History } from 'lucide-react';
import { api, ApiError, NetworkError } from '@/lib/client/api';
import { clearDraft, readDraft, writeDraft } from '@/lib/client/drafts';
import { enqueue } from '@/lib/client/outbox';
import { useSession } from '../providers';
import { cx } from '../ui';

type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'failed' | 'offline' | 'conflict';

interface Conflict {
  body: string;
  version: number;
  updatedAt: string;
}

function timeAgo(iso: string) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

/**
 * Autosaving writing area. Every keystroke is mirrored to device storage first, so nothing is lost
 * to a closed tab, a crash, or a dropped connection. Saves use version checks: if the text changed
 * on another device, the user chooses what to keep instead of silently losing either version.
 */
export function NotesEditor({
  entryId,
  titleKey,
  field,
  label,
  hint,
  placeholder,
  initialBody,
  initialVersion,
  initialSpoiler,
  rows = 4,
  maxLength,
}: {
  entryId: string;
  titleKey: string;
  field: 'notes' | 'review';
  label: string;
  hint?: string;
  placeholder: string;
  initialBody: string;
  initialVersion: number;
  initialSpoiler: boolean;
  rows?: number;
  maxLength?: number;
}) {
  const { user, online } = useSession();
  const qc = useQueryClient();
  const [text, setText] = useState(initialBody);
  const [spoiler, setSpoiler] = useState(initialSpoiler);
  const [status, setStatus] = useState<Status>('idle');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [recovered, setRecovered] = useState<{ body: string; updatedAt: string } | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const version = useRef(initialVersion);
  const textRef = useRef(text);
  const spoilerRef = useRef(spoiler);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef<Status>('idle');
  const id = `${field}-${entryId}`;

  const setS = (s: Status) => {
    statusRef.current = s;
    setStatus(s);
  };

  // Recover a local draft left behind by a closed tab or a lost connection.
  useEffect(() => {
    const d = readDraft(user.id, entryId, field);
    if (d && d.body !== initialBody) setRecovered({ body: d.body, updatedAt: d.updatedAt });
    else if (d) clearDraft(user.id, entryId, field);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryId, field, user.id]);

  // Keep in sync with server data when nothing local is pending (e.g. edits from another device).
  useEffect(() => {
    if (statusRef.current === 'idle' || statusRef.current === 'saved') {
      if (initialVersion > version.current) {
        version.current = initialVersion;
        setText(initialBody);
        textRef.current = initialBody;
        setSpoiler(initialSpoiler);
      }
    }
  }, [initialBody, initialVersion, initialSpoiler]);

  const save = useCallback(
    async (opts: { force?: boolean; baseVersion?: number } = {}) => {
      if (timer.current) clearTimeout(timer.current);
      const body = textRef.current;
      const payload = { field, body, spoiler: spoilerRef.current, baseVersion: opts.baseVersion ?? version.current, force: opts.force };
      setS('saving');
      try {
        const r = await api<{ version: number; savedAt: string }>(`/api/library/${entryId}/text`, { method: 'PUT', body: payload });
        version.current = r.version;
        setSavedAt(r.savedAt);
        setConflict(null);
        if (textRef.current === body) {
          clearDraft(user.id, entryId, field);
          setS('saved');
        } else {
          writeDraft(user.id, entryId, field, textRef.current, version.current);
          setS('dirty');
        }
        void qc.invalidateQueries({ queryKey: ['library'] });
        qc.setQueryData(['title', titleKey], (prev: unknown) => {
          const p = prev as { entry?: Record<string, unknown> } | undefined;
          if (!p?.entry) return prev;
          return { ...p, entry: { ...p.entry, [field]: body, [`${field}Version`]: r.version, [`${field}Spoiler`]: payload.spoiler } };
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const d = err.details as { body: string; version: number; updatedAt: string };
          setConflict({ body: d.body, version: d.version, updatedAt: d.updatedAt });
          setS('conflict');
        } else if (err instanceof NetworkError) {
          // Queue the write; the draft stays on this device until the server confirms.
          await enqueue({ id: crypto.randomUUID(), url: `/api/library/${entryId}/text`, method: 'PUT', body: payload, label: field === 'notes' ? 'Notes' : 'Review', coalesceKey: `text:${entryId}:${field}` });
          setS('offline');
        } else {
          setS('failed');
        }
      }
    },
    [entryId, field, qc, titleKey, user.id],
  );

  const onChange = (value: string) => {
    setText(value);
    textRef.current = value;
    writeDraft(user.id, entryId, field, value, version.current);
    setS('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 1200);
  };

  // Retry automatically when the connection returns.
  useEffect(() => {
    if (online && (statusRef.current === 'offline' || statusRef.current === 'failed')) void save();
  }, [online, save]);

  // Warn before closing the tab with unsaved writing; flush on unmount (client-side navigation).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (statusRef.current === 'dirty' || statusRef.current === 'saving' || statusRef.current === 'conflict') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (statusRef.current === 'dirty') void save();
    };
  }, [save]);

  const statusLine = (() => {
    switch (status) {
      case 'dirty':
        return { icon: null, text: 'Editing…', tone: 'text-faint' };
      case 'saving':
        return { icon: <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />, text: 'Saving…', tone: 'text-muted' };
      case 'saved':
        return { icon: <Check className="h-3.5 w-3.5" aria-hidden />, text: `Saved ${savedAt ? timeAgo(savedAt) : ''}`, tone: 'text-watching' };
      case 'offline':
        return { icon: <CloudOff className="h-3.5 w-3.5" aria-hidden />, text: 'Saved on this device. Will sync when online.', tone: 'text-hold' };
      case 'failed':
        return { icon: <AlertTriangle className="h-3.5 w-3.5" aria-hidden />, text: "Couldn't save. Your text is kept on this device.", tone: 'text-danger' };
      case 'conflict':
        return { icon: <AlertTriangle className="h-3.5 w-3.5" aria-hidden />, text: 'Edited on another device', tone: 'text-hold' };
      default:
        return null;
    }
  })();

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[14px] font-semibold text-ink">
          {label}
        </label>
        <span className={cx('flex items-center gap-1 text-[12px] font-medium', statusLine?.tone)} role="status" aria-live="polite">
          {statusLine?.icon}
          {statusLine?.text}
        </span>
      </div>
      {hint && <p className="mb-2 text-[13px] text-muted">{hint}</p>}

      {recovered && (
        <div className="mb-2 rounded-stub border border-accent/40 bg-accent-soft px-3 py-2.5 text-[13px]" role="alert">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <History className="h-4 w-4 text-accent" aria-hidden /> Unsaved changes from {timeAgo(recovered.updatedAt)} were recovered on this device.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              className="btn-primary !min-h-[36px] !px-3 !text-[13px]"
              onClick={() => {
                onChange(recovered.body);
                setRecovered(null);
              }}
            >
              Restore them
            </button>
            <button
              className="btn-ghost !min-h-[36px] !px-3 !text-[13px]"
              onClick={() => {
                clearDraft(user.id, entryId, field);
                setRecovered(null);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {conflict && (
        <div className="mb-2 rounded-stub border border-hold/50 bg-hold/5 p-3 text-[13px]" role="alert">
          <p className="font-semibold text-ink">This was changed on another device {timeAgo(conflict.updatedAt)}.</p>
          <p className="mt-1 text-muted">Their version:</p>
          <blockquote className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border border-line bg-surface p-2 text-ink">{conflict.body || '(empty)'}</blockquote>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-primary !min-h-[36px] !px-3 !text-[13px]" onClick={() => void save({ force: true })}>
              Keep mine
            </button>
            <button
              className="btn-quiet !min-h-[36px] !px-3 !text-[13px]"
              onClick={() => {
                version.current = conflict.version;
                setText(conflict.body);
                textRef.current = conflict.body;
                clearDraft(user.id, entryId, field);
                setConflict(null);
                setS('saved');
              }}
            >
              Use theirs
            </button>
            <button
              className="btn-quiet !min-h-[36px] !px-3 !text-[13px]"
              onClick={() => {
                const merged = `${conflict.body.trimEnd()}\n\n———\n\n${textRef.current.trimStart()}`;
                setText(merged);
                textRef.current = merged;
                void save({ baseVersion: conflict.version });
              }}
            >
              Keep both
            </button>
          </div>
        </div>
      )}

      <textarea
        id={id}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => statusRef.current === 'dirty' && void save()}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        className="field resize-y font-display text-[17px] leading-[1.6]"
      />
      <div className="mt-1.5 flex items-center justify-between">
        <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-[13px] text-muted">
          <input
            type="checkbox"
            checked={spoiler}
            onChange={(e) => {
              setSpoiler(e.target.checked);
              spoilerRef.current = e.target.checked;
              void save();
            }}
            className="h-4 w-4 accent-[rgb(var(--accent))]"
          />
          Contains spoilers
        </label>
        {maxLength && (
          <span className="num text-[12px] text-faint">
            {text.length}/{maxLength}
          </span>
        )}
      </div>
    </div>
  );
}
