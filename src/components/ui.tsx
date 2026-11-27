'use client';

import { forwardRef, useState, type ReactNode } from 'react';
import * as RDialog from '@radix-ui/react-dialog';
import { X, Heart, AlertTriangle, WifiOff } from 'lucide-react';
import { TMDB_IMAGE_BASE, STATUS_LABEL, STATUS_SHORT, type WatchStatus } from '@/lib/config';
import { formatRating, ratingAriaText } from '@/lib/rating';

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

// ───────────────────────── Artwork ─────────────────────────

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

// Restrained duotones for generated poster art (background, ink).
const FALLBACK_TONES: [string, string][] = [
  ['#2B2F4A', '#E9E4FF'],
  ['#3E2A3F', '#F6E3EE'],
  ['#23392F', '#E1F2E8'],
  ['#4A2F23', '#F8E6DA'],
  ['#1F3442', '#DDEFF7'],
  ['#3A3524', '#F3EED8'],
];

const POSTER_WIDTHS = [92, 154, 185, 342, 500, 780];

export function Poster({
  path,
  title,
  year,
  className,
  sizes = '(max-width: 640px) 45vw, 200px',
  priority = false,
  rounded = true,
}: {
  path: string | null | undefined;
  title: string;
  year?: number | null;
  className?: string;
  sizes?: string;
  priority?: boolean;
  rounded?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const showImage = path && !failed;
  const [bg, fg] = FALLBACK_TONES[hash(title) % FALLBACK_TONES.length];
  return (
    <div
      className={cx('relative aspect-[2/3] w-full overflow-hidden bg-sunken', rounded && 'rounded-poster', className)}
      style={!showImage ? { background: bg, color: fg } : undefined}
    >
      {showImage ? (
        <>
          {!loaded && <div className="skeleton absolute inset-0 rounded-none" aria-hidden />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${TMDB_IMAGE_BASE}/w342${path}`}
            srcSet={POSTER_WIDTHS.map((w) => `${TMDB_IMAGE_BASE}/w${w}${path} ${w}w`).join(', ')}
            sizes={sizes}
            alt=""
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={cx('absolute inset-0 h-full w-full object-cover transition-opacity duration-300', loaded ? 'opacity-100' : 'opacity-0')}
          />
        </>
      ) : (
        <div className="poster-art absolute inset-0 flex flex-col justify-between p-[9%]" aria-hidden>
          <div className="h-px w-1/3 opacity-50" style={{ background: fg }} />
          <div>
            <p className="poster-art-title font-display font-medium leading-[1.12] line-clamp-5">{title}</p>
            {year ? <p className="num mt-2 text-[11px] opacity-70">{year}</p> : null}
          </div>
        </div>
      )}
    </div>
  );
}

export function Portrait({ path, name, className }: { path: string | null | undefined; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  const [bg, fg] = FALLBACK_TONES[hash(name) % FALLBACK_TONES.length];
  return (
    <div className={cx('relative aspect-[2/3] w-full overflow-hidden rounded-poster bg-sunken', className)}>
      {path && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`${TMDB_IMAGE_BASE}/w185${path}`}
          srcSet={`${TMDB_IMAGE_BASE}/w185${path} 185w, ${TMDB_IMAGE_BASE}/h632${path} 421w`}
          sizes="120px"
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center font-display text-2xl" style={{ background: bg, color: fg }} aria-hidden>
          {initials || '?'}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── The collection stamp ─────────────────────────

/** A violet library date stamp: marks titles you've kept. */
export function Stamp({ label = 'Kept', animate = false, className }: { label?: string; animate?: boolean; className?: string }) {
  return (
    <span
      className={cx(
        'pointer-events-none inline-flex h-[46px] w-[46px] -rotate-[14deg] select-none items-center justify-center rounded-full border-[1.5px] border-accent text-accent',
        animate && 'anim-stamp',
        className,
      )}
      aria-hidden
    >
      <span className="flex h-[38px] w-[38px] items-center justify-center rounded-full border border-dashed border-accent/70 bg-surface/80 text-[10px] font-bold uppercase tracking-[0.08em] backdrop-blur-sm">
        {label}
      </span>
    </span>
  );
}

// ───────────────────────── Ratings & status ─────────────────────────

export function RatingBadge({ value, size = 'md', className }: { value: number | null; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const unrated = value === null || value === undefined;
  return (
    <span
      className={cx(
        'num inline-flex items-baseline gap-0.5 font-display',
        unrated ? 'text-faint' : 'text-accent',
        size === 'sm' && 'text-[13px]',
        size === 'md' && 'text-[17px] font-medium',
        size === 'lg' && 'text-[34px] font-medium leading-none',
        className,
      )}
      aria-label={`My rating: ${ratingAriaText(value)}`}
    >
      {unrated ? <span className={cx('font-sans', size === 'lg' ? 'text-[15px] font-semibold' : 'text-[12px] font-medium')}>Unrated</span> : formatRating(value)}
      {!unrated && size !== 'sm' && <span className="text-[0.55em] text-faint">/10</span>}
    </span>
  );
}

const STATUS_DOT: Record<WatchStatus, string> = {
  plan_to_watch: 'bg-faint',
  watching: 'bg-watching',
  completed: 'bg-ink',
  on_hold: 'bg-hold',
  dropped: 'bg-dropped',
};

export function StatusChip({ status, short = false, className }: { status: WatchStatus; short?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-[12px] font-medium text-muted', className)}>
      <span className={cx('h-1.5 w-1.5 rounded-full', STATUS_DOT[status])} aria-hidden />
      {short ? STATUS_SHORT[status] : STATUS_LABEL[status]}
    </span>
  );
}

export function FavoriteMark({ on, className }: { on: boolean; className?: string }) {
  if (!on) return null;
  return <Heart className={cx('h-3.5 w-3.5 fill-accent text-accent', className)} aria-label="Favorite" />;
}

// ───────────────────────── States ─────────────────────────

export function EmptyState({ title, body, action, icon }: { title: string; body?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      {icon && <div className="mb-4 text-faint">{icon}</div>}
      <h2 className="font-display text-[22px] font-medium">{title}</h2>
      {body && <div className="mt-2 text-[15px] text-muted">{body}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cx('flex items-start gap-3 rounded-stub border border-hold/30 bg-hold/5 px-4 py-3 text-[14px]', className)}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-hold" aria-hidden />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <button className="text-[13px] font-semibold text-accent hover:underline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function OfflineNote({ children }: { children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-stub border border-line bg-sunken px-4 py-3 text-[14px] text-muted" role="status">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
      {children ?? "You're offline. Showing what's saved on this device."}
    </div>
  );
}

export function PosterGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(156px,1fr))]" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <div className="skeleton aspect-[2/3] w-full rounded-poster" />
          <div className="skeleton mt-3 h-3.5 w-4/5" />
          <div className="skeleton mt-2 h-3 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export function RowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="divide-y divide-line" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-4 py-3">
          <div className="skeleton h-[72px] w-12 rounded-poster" />
          <div className="flex-1">
            <div className="skeleton h-4 w-1/2" />
            <div className="skeleton mt-2 h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ───────────────────────── Dialog ─────────────────────────

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="anim-fade fixed inset-0 z-50 bg-[rgb(var(--shadow)/0.45)] backdrop-blur-[2px]" />
        <RDialog.Content
          className={cx(
            'fixed z-50 flex max-h-[92dvh] flex-col bg-surface shadow-pop focus:outline-none',
            'inset-x-0 bottom-0 rounded-t-[18px] anim-sheet sm:anim-in',
            'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[14px]',
            size === 'sm' && 'sm:w-[420px]',
            size === 'md' && 'sm:w-[560px]',
            size === 'lg' && 'sm:w-[760px]',
          )}
        >
          <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-5">
            <div>
              <RDialog.Title className="font-display text-[21px] font-medium leading-tight">{title}</RDialog.Title>
              {description ? (
                <RDialog.Description className="mt-1 text-[14px] text-muted">{description}</RDialog.Description>
              ) : (
                <RDialog.Description className="sr-only">{title}</RDialog.Description>
              )}
            </div>
            <RDialog.Close className="icon-btn -mr-2 -mt-2" aria-label="Close">
              <X className="h-5 w-5" />
            </RDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
          {footer && <div className="pb-safe flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export const VisuallyHidden = forwardRef<HTMLSpanElement, { children: ReactNode }>(function VisuallyHidden({ children }, ref) {
  return (
    <span ref={ref} className="sr-only">
      {children}
    </span>
  );
});

export function Spoiler({ children, hidden: initial, label = 'Spoiler' }: { children: ReactNode; hidden: boolean; label?: string }) {
  const [hidden, setHidden] = useState(initial);
  if (!hidden) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => setHidden(false)}
      className="group relative block w-full rounded-md text-left"
      aria-label={`${label} hidden. Show it.`}
    >
      <span className="block select-none blur-[6px] [mask-image:linear-gradient(black,black)]" aria-hidden>
        {children}
      </span>
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-semibold text-muted shadow-lift group-hover:text-ink">
          Show {label.toLowerCase()}
        </span>
      </span>
    </button>
  );
}

export function kindLabel(kind: 'movie' | 'tv', format?: string | null): string {
  if (kind === 'movie') return 'Movie';
  if (format === 'Miniseries') return 'Miniseries';
  if (format === 'Documentary') return 'Docuseries';
  return 'Series';
}
