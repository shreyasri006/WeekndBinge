'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Home, Search, Library, User, FolderHeart, NotebookPen, BarChart3, Shuffle, Plus, CloudOff, RefreshCw, Command } from 'lucide-react';
import { APP_NAME } from '@/lib/config';
import { useSession } from './providers';
import { CommandPalette } from './command-palette';
import { cx } from './ui';

const PRIMARY = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/library', label: 'Library', icon: Library },
];
const SECONDARY = [
  { href: '/collections', label: 'Collections', icon: FolderHeart },
  { href: '/diary', label: 'Diary', icon: NotebookPen },
  { href: '/stats', label: 'Stats', icon: BarChart3 },
  { href: '/pick', label: 'Pick for me', icon: Shuffle },
];

function isActive(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      {/* A ticket stub with a notch — the product's mark. */}
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden className="text-accent">
        <path
          d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V9a3 3 0 0 0 0 6v3.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V15a3 3 0 0 0 0-6V5.5Z"
          fill="currentColor"
        />
        <path d="M14.5 6.5v11" stroke="rgb(var(--paper))" strokeWidth="1.4" strokeDasharray="1.6 1.8" />
      </svg>
      <span className="font-display text-[22px] font-semibold italic tracking-[-0.02em]">{APP_NAME}</span>
    </span>
  );
}

function SyncIndicator({ compact = false }: { compact?: boolean }) {
  const { online, pending } = useSession();
  if (online && !pending.length) return null;
  return (
    <div
      role="status"
      className={cx(
        'flex items-center gap-2 rounded-full border border-line bg-surface text-[12px] font-medium text-muted',
        compact ? 'px-2.5 py-1' : 'px-3 py-1.5',
      )}
    >
      {online ? <RefreshCw className="h-3.5 w-3.5 animate-spin [animation-duration:2s]" aria-hidden /> : <CloudOff className="h-3.5 w-3.5" aria-hidden />}
      <span>
        {!online ? 'Offline' : 'Syncing'}
        {pending.length ? ` · ${pending.length} pending` : ''}
      </span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { mode, user } = useSession();
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Keyboard shortcuts: ⌘K / Ctrl+K palette, "/" search, g+h/l/s navigation.
  useEffect(() => {
    let lastG = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        router.push('/search');
        return;
      }
      if (e.key === 'g') {
        lastG = Date.now();
        return;
      }
      if (Date.now() - lastG < 900) {
        const map: Record<string, string> = { h: '/', s: '/search', l: '/library', c: '/collections', d: '/diary', p: '/pick' };
        if (map[e.key]) {
          e.preventDefault();
          router.push(map[e.key]);
        }
        lastG = 0;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:shadow-pop">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-line bg-paper px-4 pb-4 pt-6 lg:flex">
        <Link href="/" className="mb-7 px-2" aria-label={`${APP_NAME} home`}>
          <Wordmark />
        </Link>
        <button
          onClick={() => setPaletteOpen(true)}
          className="mb-5 flex h-10 items-center gap-2 rounded-stub border border-line bg-surface px-3 text-left text-[14px] text-faint hover:border-ink/30"
        >
          <Search className="h-4 w-4" aria-hidden />
          <span className="flex-1">Jump to…</span>
          <kbd className="flex items-center gap-0.5 rounded border border-line px-1.5 text-[11px] text-faint">
            <Command className="h-3 w-3" aria-hidden />K
          </kbd>
        </button>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {[...PRIMARY, ...SECONDARY].map((item, i) => (
            <div key={item.href}>
              {i === PRIMARY.length && <div className="my-3 h-px bg-line" />}
              <NavLink href={item.href} label={item.label} icon={item.icon} active={isActive(path, item.href)} />
            </div>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <Link href="/add" className="btn-quiet justify-start">
            <Plus className="h-4 w-4" aria-hidden /> Add a title manually
          </Link>
          <SyncIndicator />
          <NavLink href="/profile" label={user.email ?? 'Profile'} icon={User} active={isActive(path, '/profile')} />
          {(mode.auth === 'demo' || mode.metadata === 'demo') && <DemoBadge />}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper/90 px-4 backdrop-blur lg:hidden">
        <Link href="/" aria-label={`${APP_NAME} home`}>
          <Wordmark />
        </Link>
        <div className="flex items-center gap-1">
          <SyncIndicator compact />
          {(mode.auth === 'demo' || mode.metadata === 'demo') && <DemoBadge compact />}
        </div>
      </header>

      <main id="main" className="pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-10 lg:pl-[232px]">
        <div className="mx-auto w-full max-w-[1240px] px-4 pt-5 sm:px-6 lg:px-10 lg:pt-8">{children}</div>
      </main>

      {/* Mobile bottom navigation */}
      <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur lg:hidden">
        <ul className="mx-auto grid max-w-md grid-cols-4">
          {[...PRIMARY, { href: '/profile', label: 'Profile', icon: User }].map((item) => {
            const active = isActive(path, item.href) || (item.href === '/profile' && SECONDARY.some((s) => isActive(path, s.href)));
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cx('flex h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold', active ? 'text-accent' : 'text-muted')}
                >
                  <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

function NavLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof Home; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex h-10 items-center gap-3 rounded-stub px-3 text-[14px] font-medium transition-colors',
        active ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-sunken hover:text-ink',
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </Link>
  );
}

function DemoBadge({ compact = false }: { compact?: boolean }) {
  const { mode } = useSession();
  const text = mode.metadata === 'demo' ? 'Demo data' : 'Demo sign-in';
  return (
    <Link
      href="/about#demo"
      className={cx('inline-flex items-center justify-center rounded-full border border-dashed border-hold/60 font-semibold text-hold', compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-[12px]')}
      title="This instance uses sample data or demo sign-in. See setup instructions."
    >
      {text}
    </Link>
  );
}
