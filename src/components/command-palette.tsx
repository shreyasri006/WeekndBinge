'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import * as RDialog from '@radix-ui/react-dialog';
import { Search, Home, Library, FolderHeart, NotebookPen, BarChart3, Shuffle, Plus, Upload, Settings, SunMoon, Film } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useSession } from './providers';
import type { LibraryItem } from '@/server/library';

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const { preferences, setPreference } = useSession();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<LibraryItem[]>([]);

  useEffect(() => {
    if (!open) setQ('');
  }, [open]);

  useEffect(() => {
    if (!q.trim()) {
      setItems([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<{ items: LibraryItem[] }>(`/api/library?q=${encodeURIComponent(q)}&pageSize=6&sort=updated`, { signal: ctrl.signal })
        .then((r) => setItems(r.items))
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const nav = [
    { label: 'Home', href: '/', icon: Home, hint: 'g h' },
    { label: 'Library', href: '/library', icon: Library, hint: 'g l' },
    { label: 'Collections', href: '/collections', icon: FolderHeart, hint: 'g c' },
    { label: 'Diary', href: '/diary', icon: NotebookPen, hint: 'g d' },
    { label: 'Stats', href: '/stats', icon: BarChart3 },
    { label: 'Pick something for me', href: '/pick', icon: Shuffle, hint: 'g p' },
    { label: 'Add a title manually', href: '/add', icon: Plus },
    { label: 'Import or export', href: '/import', icon: Upload },
    { label: 'Settings', href: '/profile', icon: Settings },
  ];

  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="anim-fade fixed inset-0 z-50 bg-[rgb(var(--shadow)/0.45)]" />
        <RDialog.Content className="anim-in fixed left-1/2 top-[12vh] z-50 w-[min(600px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-[14px] border border-line bg-surface shadow-pop">
          <RDialog.Title className="sr-only">Command palette</RDialog.Title>
          <RDialog.Description className="sr-only">Search your library or jump to a page.</RDialog.Description>
          <Command label="Command palette" shouldFilter={true} loop>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="h-4 w-4 text-faint" aria-hidden />
              <Command.Input
                value={q}
                onValueChange={setQ}
                placeholder="Search your library or jump to…"
                className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
              />
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-center text-[14px] text-muted">Nothing here. Press Enter to search the catalog.</Command.Empty>
              {items.length > 0 && (
                <Command.Group heading="In your library" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-faint">
                  {items.map((it) => (
                    <Item key={it.entryId} value={`${it.title} ${it.originalTitle ?? ''} ${q}`} onSelect={() => go(`/title/${it.key}`)}>
                      <Film className="h-4 w-4" aria-hidden />
                      <span className="flex-1 truncate">{it.title}</span>
                      <span className="text-[12px] text-faint">
                        {it.year ?? ''}
                        {it.matched.includes('notes') ? ' · matched your notes' : ''}
                      </span>
                    </Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Go to" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-faint">
                {nav.map((n) => (
                  <Item key={n.href} onSelect={() => go(n.href)} value={n.label}>
                    <n.icon className="h-4 w-4" aria-hidden />
                    <span className="flex-1">{n.label}</span>
                    {n.hint && <kbd className="text-[11px] text-faint">{n.hint}</kbd>}
                  </Item>
                ))}
                <Item
                  value="toggle theme dark light"
                  onSelect={() => {
                    const next = preferences.theme === 'dark' ? 'light' : preferences.theme === 'light' ? 'system' : 'dark';
                    setPreference('theme', next);
                  }}
                >
                  <SunMoon className="h-4 w-4" aria-hidden /> Switch theme (now {preferences.theme ?? 'system'})
                </Item>
              </Command.Group>
              {q.trim() && (
                <Command.Group heading="Catalog" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-faint">
                  <Item onSelect={() => go(`/search?q=${encodeURIComponent(q)}`)} value="search the catalog" keywords={[q]}>
                    <Search className="h-4 w-4" aria-hidden /> Search movies, shows and people for “{q}”
                  </Item>
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

function Item({ children, onSelect, value, keywords }: { children: React.ReactNode; onSelect: () => void; value: string; keywords?: string[] }) {
  return (
    <Command.Item
      value={value}
      keywords={keywords}
      onSelect={onSelect}
      className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-stub px-3 text-[14px] text-ink data-[selected=true]:bg-accent-soft data-[selected=true]:text-accent"
    >
      {children}
    </Command.Item>
  );
}
