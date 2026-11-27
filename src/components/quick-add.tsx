'use client';

import { useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, Plus, Loader2 } from 'lucide-react';
import { STATUSES, STATUS_LABEL, type WatchStatus } from '@/lib/config';
import { useSaveTitle } from '@/lib/client/hooks';
import { cx } from './ui';
import { toast } from 'sonner';

/** Save with one tap (Plan to watch), or pick a status from the attached menu. */
export function QuickAdd({
  titleKey,
  title,
  saved,
  onSaved,
  size = 'md',
}: {
  titleKey: string;
  title: string;
  saved: boolean;
  onSaved?: () => void;
  size?: 'sm' | 'md';
}) {
  const save = useSaveTitle();
  const [busy, setBusy] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  async function run(status?: WatchStatus) {
    setBusy(true);
    const r = await save(titleKey, status);
    setBusy(false);
    if (r.ok) {
      setJustSaved(true);
      onSaved?.();
      if (!r.queued) toast.success(`Saved “${title}”`, { description: status ? STATUS_LABEL[status] : 'Added to Plan to watch' });
    }
  }

  if (saved || justSaved) {
    return (
      <span className={cx('inline-flex items-center gap-1.5 font-semibold text-accent', size === 'sm' ? 'text-[12px]' : 'text-[13px]')}>
        <Check className="h-4 w-4" aria-hidden /> In library
      </span>
    );
  }

  return (
    <div className="inline-flex items-stretch overflow-hidden rounded-full border border-line bg-surface">
      <button
        type="button"
        onClick={() => run()}
        disabled={busy}
        className={cx('inline-flex items-center gap-1.5 pl-3 pr-2 font-semibold text-ink hover:bg-sunken', size === 'sm' ? 'h-9 text-[12px]' : 'h-10 text-[13px]')}
        aria-label={`Save ${title} to Plan to watch`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
        Save
      </button>
      <Menu.Root>
        <Menu.Trigger
          className={cx('inline-flex items-center border-l border-line px-2 text-muted hover:bg-sunken hover:text-ink', size === 'sm' ? 'h-9' : 'h-10')}
          aria-label={`Save ${title} with a status`}
          disabled={busy}
        >
          <ChevronDown className="h-4 w-4" aria-hidden />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={6} className="anim-in z-50 min-w-[180px] rounded-stub border border-line bg-surface p-1 shadow-pop">
            <Menu.Label className="px-3 py-1.5 text-[12px] font-semibold text-faint">Save as</Menu.Label>
            {STATUSES.map((s) => (
              <Menu.Item key={s} onSelect={() => run(s)} className="flex min-h-[40px] cursor-pointer items-center rounded-md px-3 text-[14px] outline-none data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent">
                {STATUS_LABEL[s]}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
