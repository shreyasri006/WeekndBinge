'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatRating, RATING_MAX, RATING_MIN, RATING_STEP, snapRating } from '@/lib/rating';
import { cx } from './ui';

/**
 * Rating slider: 0.5–10 in 0.5 steps, drawn as twenty ticket "punches".
 * Works by tap, drag, and keyboard (arrows ±0.5, PageUp/PageDown ±1, Home/End). Clearing is a
 * separate explicit action so "unrated" is never confused with a low score.
 */
export function RatingControl({
  value,
  onChange,
  onClear,
  label = 'Your rating',
  compact = false,
}: {
  value: number | null;
  onChange: (v: number) => void;
  onClear?: () => void;
  label?: string;
  compact?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  // Local value so rapid key presses build on each other before the save round-trips.
  const [local, setLocal] = useState<number | null>(value);
  const localRef = useRef<number | null>(value);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);
  useEffect(() => {
    if (!pending.current) {
      setLocal(value);
      localRef.current = value;
    }
  }, [value]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // Closing a dialog mid-debounce still saves the last value.
  useEffect(() => () => {
    if (pending.current) {
      clearTimeout(pending.current);
      pending.current = null;
      if (localRef.current !== null) onChangeRef.current(localRef.current);
    }
  }, []);
  const shown = preview ?? local;

  const commit = (v: number, delay = 0) => {
    setLocal(v);
    localRef.current = v;
    if (pending.current) clearTimeout(pending.current);
    if (!delay) {
      pending.current = null;
      onChange(v);
      return;
    }
    pending.current = setTimeout(() => {
      pending.current = null;
      onChange(v);
    }, delay);
  };

  const valueAt = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return snapRating(Math.max(RATING_MIN, Math.ceil(ratio * 20) / 2));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setPreview(valueAt(e.clientX));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) setPreview(valueAt(e.clientX));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    const v = valueAt(e.clientX);
    setPreview(null);
    if (v !== null) commit(v);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const base = localRef.current ?? 0;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = base + RATING_STEP;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = base - RATING_STEP;
    else if (e.key === 'PageUp') next = base + 1;
    else if (e.key === 'PageDown') next = base - 1;
    else if (e.key === 'Home') next = RATING_MIN;
    else if (e.key === 'End') next = RATING_MAX;
    else if ((e.key === 'Delete' || e.key === 'Backspace') && onClear) {
      e.preventDefault();
      if (pending.current) clearTimeout(pending.current);
      pending.current = null;
      setLocal(null);
      localRef.current = null;
      onClear();
      return;
    }
    if (next !== null) {
      e.preventDefault();
      commit(snapRating(Math.max(RATING_MIN, next)), 450);
    }
  };

  return (
    <div className="select-none">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[13px] font-semibold text-muted">{label}</span>
        <span className="num font-display text-[28px] font-medium leading-none" aria-hidden>
          {shown === null ? <span className="font-sans text-[14px] font-semibold text-faint">Unrated</span> : <span className="text-accent">{formatRating(shown)}</span>}
        </span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={RATING_MIN}
        aria-valuemax={RATING_MAX}
        aria-valuenow={local ?? undefined}
        aria-valuetext={local === null ? 'Unrated' : `${formatRating(local)} out of 10`}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragging.current = false;
          setPreview(null);
        }}
        className={cx('flex touch-none cursor-pointer items-end gap-[3px] rounded-md py-2', compact ? 'h-10' : 'h-12')}
      >
        {Array.from({ length: 20 }, (_, i) => {
          const step = (i + 1) / 2;
          const on = shown !== null && step <= shown;
          const whole = (i + 1) % 2 === 0;
          return (
            <span
              key={i}
              className={cx(
                'flex-1 rounded-[2px] transition-colors duration-75',
                whole ? 'h-full' : 'h-[70%]',
                on ? 'bg-accent' : 'bg-line',
              )}
            />
          );
        })}
      </div>
      <div className="num mt-1 flex justify-between text-[11px] text-faint" aria-hidden>
        <span>0.5</span>
        <span>5</span>
        <span>10</span>
      </div>
      {onClear && local !== null && (
        <button
          type="button"
          onClick={() => {
            if (pending.current) clearTimeout(pending.current);
            pending.current = null;
            setLocal(null);
            localRef.current = null;
            onClear();
          }} className="mt-2 text-[13px] font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
          Remove rating
        </button>
      )}
    </div>
  );
}
