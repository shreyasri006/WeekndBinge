'use client';

import { useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { toast } from 'sonner';
import { ListChecks, Tag, FolderPlus, Heart, X } from 'lucide-react';
import { api } from '@/lib/client/api';
import { STATUSES, STATUS_LABEL } from '@/lib/config';
import { useInvalidateLibrary } from '@/lib/client/hooks';
import { Dialog } from '../ui';
import type { Facets } from './filters';

type Action =
  | { type: 'status'; status: (typeof STATUSES)[number] }
  | { type: 'favorite'; favorite: boolean }
  | { type: 'addTag'; name: string }
  | { type: 'removeTag'; tagId: string }
  | { type: 'addToCollection'; collectionId: string }
  | { type: 'removeFromCollection'; collectionId: string };

const itemCls = 'flex min-h-[42px] cursor-pointer items-center rounded-md px-3 text-[14px] outline-none data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent';

/** Bulk changes always confirm, and say exactly how many titles they touch. */
export function BulkBar({ selected, allIds, onSelectAll, onClear, onDone, facets }: { selected: string[]; allIds: string[]; onSelectAll: () => void; onClear: () => void; onDone: () => void; facets?: Facets }) {
  const invalidate = useInvalidateLibrary();
  const [pending, setPending] = useState<{ action: Action; label: string } | null>(null);
  const [tagName, setTagName] = useState('');
  const [tagOpen, setTagOpen] = useState(false);
  const n = selected.length;

  async function run(action: Action) {
    try {
      const r = await api<{ updated: number }>('/api/library/bulk', { method: 'POST', body: { entryIds: selected, action } });
      toast.success(`Updated ${r.updated} title${r.updated === 1 ? '' : 's'}`);
      invalidate();
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const ask = (action: Action, label: string) => setPending({ action, label });

  return (
    <>
      <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-40 flex justify-center px-3 lg:bottom-6 lg:pl-[232px]" role="region" aria-label="Bulk actions">
        <div className="anim-in flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1.5 shadow-pop">
          <span className="num whitespace-nowrap px-3 text-[13px] font-semibold">{n} selected</span>
          <button className="whitespace-nowrap rounded-full px-3 py-2 text-[12px] font-semibold text-muted hover:text-ink" onClick={n === allIds.length ? onClear : onSelectAll}>
            {n === allIds.length ? 'None' : 'All shown'}
          </button>
          <Menu.Root>
            <Menu.Trigger className="btn-ghost !min-h-[40px] !px-3 !text-[13px]" disabled={!n}>
              <ListChecks className="h-4 w-4" aria-hidden /> Status
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content side="top" sideOffset={8} className="anim-in z-50 min-w-[180px] rounded-stub border border-line bg-surface p-1 shadow-pop">
                {STATUSES.map((s) => (
                  <Menu.Item key={s} className={itemCls} onSelect={() => ask({ type: 'status', status: s }, `Set ${n} title${n === 1 ? '' : 's'} to ${STATUS_LABEL[s]}?`)}>
                    {STATUS_LABEL[s]}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          <Menu.Root>
            <Menu.Trigger className="btn-ghost !min-h-[40px] !px-3 !text-[13px]" disabled={!n}>
              <Tag className="h-4 w-4" aria-hidden /> Tag
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content side="top" sideOffset={8} className="anim-in z-50 max-h-[50vh] min-w-[200px] overflow-y-auto rounded-stub border border-line bg-surface p-1 shadow-pop">
                <Menu.Item className={itemCls} onSelect={() => setTagOpen(true)}>
                  Add a tag…
                </Menu.Item>
                {(facets?.tags ?? []).length > 0 && <Menu.Separator className="my-1 h-px bg-line" />}
                {(facets?.tags ?? []).map((t) => (
                  <Menu.Item key={t.id} className={itemCls} onSelect={() => ask({ type: 'removeTag', tagId: t.id }, `Remove #${t.name} from ${n} title${n === 1 ? '' : 's'}?`)}>
                    Remove #{t.name}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          <Menu.Root>
            <Menu.Trigger className="btn-ghost !min-h-[40px] !px-3 !text-[13px]" disabled={!n}>
              <FolderPlus className="h-4 w-4" aria-hidden /> Collection
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content side="top" sideOffset={8} className="anim-in z-50 max-h-[50vh] min-w-[220px] overflow-y-auto rounded-stub border border-line bg-surface p-1 shadow-pop">
                {(facets?.collections ?? []).length === 0 && <p className="px-3 py-2 text-[13px] text-muted">Create a collection first.</p>}
                {(facets?.collections ?? []).map((c) => (
                  <Menu.Item key={c.id} className={itemCls} onSelect={() => ask({ type: 'addToCollection', collectionId: c.id }, `Add ${n} title${n === 1 ? '' : 's'} to “${c.name}”?`)}>
                    Add to {c.name}
                  </Menu.Item>
                ))}
                {(facets?.collections ?? []).map((c) => (
                  <Menu.Item key={`rm-${c.id}`} className={itemCls} onSelect={() => ask({ type: 'removeFromCollection', collectionId: c.id }, `Remove ${n} title${n === 1 ? '' : 's'} from “${c.name}”?`)}>
                    Remove from {c.name}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          <button className="btn-ghost !min-h-[40px] !px-3 !text-[13px]" disabled={!n} onClick={() => ask({ type: 'favorite', favorite: true }, `Mark ${n} title${n === 1 ? '' : 's'} as favorites?`)}>
            <Heart className="h-4 w-4" aria-hidden /> Favorite
          </button>
          <button className="icon-btn !h-10 !w-10" onClick={onClear} aria-label="Clear selection">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <Dialog
        open={Boolean(pending)}
        onOpenChange={(o) => !o && setPending(null)}
        title="Confirm bulk change"
        size="sm"
        description={pending?.label}
        footer={
          <>
            <button className="btn-ghost" onClick={() => setPending(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                if (pending) void run(pending.action);
                setPending(null);
              }}
            >
              Apply to {n}
            </button>
          </>
        }
      />
      <Dialog
        open={tagOpen}
        onOpenChange={setTagOpen}
        title={`Tag ${n} title${n === 1 ? '' : 's'}`}
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setTagOpen(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={!tagName.trim()}
              onClick={() => {
                void run({ type: 'addTag', name: tagName.trim() });
                setTagOpen(false);
                setTagName('');
              }}
            >
              Add tag
            </button>
          </>
        }
      >
        <label className="label" htmlFor="bulk-tag">
          Tag name
        </label>
        <input id="bulk-tag" className="field" value={tagName} onChange={(e) => setTagName(e.target.value)} maxLength={60} placeholder="e.g. weekend" list="bulk-tag-list" />
        <datalist id="bulk-tag-list">
          {(facets?.tags ?? []).map((t) => (
            <option key={t.id} value={t.name} />
          ))}
        </datalist>
      </Dialog>
    </>
  );
}
