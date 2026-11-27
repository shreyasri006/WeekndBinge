'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FolderHeart, NotebookPen, BarChart3, Shuffle, Upload, Download, LogOut, Plus, Info, ChevronRight, Users, Trash2, Keyboard } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useSession } from '@/components/providers';
import { Dialog, Portrait, cx } from '@/components/ui';
import { countryName } from '@/lib/classification';
import { APP_NAME } from '@/lib/config';

export default function ProfilePage() {
  const { user, mode, preferences, setPreference, signOut, pending } = useSession();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const fav = useQuery({ queryKey: ['favorite-people'], queryFn: () => api<{ people: { key: string; name: string; profilePath: string | null; department: string | null; inLibrary: number }[] }>('/api/favorites/people') });

  const links = [
    { href: '/collections', label: 'Collections', icon: FolderHeart },
    { href: '/diary', label: 'Diary', icon: NotebookPen },
    { href: '/stats', label: 'Stats & year in review', icon: BarChart3 },
    { href: '/pick', label: 'Pick something for me', icon: Shuffle },
    { href: '/add', label: 'Add a title manually', icon: Plus },
    { href: '/import', label: 'Import a list', icon: Upload },
  ];

  return (
    <div className="mx-auto max-w-[720px] space-y-8">
      <header>
        <h1 className="font-display text-[32px] font-medium tracking-[-0.015em] sm:text-[38px]">You</h1>
        <p className="text-[14px] text-muted">
          {user.email}
          {mode.auth === 'demo' && ' · demo sign-in'}
        </p>
      </header>

      <nav aria-label="More" className="overflow-hidden rounded-stub border border-line bg-surface lg:hidden">
        <ul className="divide-y divide-line">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex min-h-[52px] items-center gap-3 px-4 text-[15px] hover:bg-sunken/60">
                <l.icon className="h-5 w-5 text-muted" aria-hidden /> <span className="flex-1">{l.label}</span>
                <ChevronRight className="h-4 w-4 text-faint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="look-h">
        <h2 id="look-h" className="section-title mb-3">Appearance & behavior</h2>
        <div className="divide-y divide-line rounded-stub border border-line bg-surface">
          <Row label="Theme">
            <div className="flex rounded-full border border-line p-0.5" role="radiogroup" aria-label="Theme">
              {(['system', 'light', 'dark'] as const).map((t) => (
                <button key={t} role="radio" aria-checked={(preferences.theme ?? 'system') === t} className={cx('h-9 rounded-full px-3 text-[13px] font-semibold capitalize', (preferences.theme ?? 'system') === t ? 'bg-ink text-paper' : 'text-muted')} onClick={() => setPreference('theme', t)}>
                  {t}
                </button>
              ))}
            </div>
          </Row>
          <Row label="Streaming region" hint="Used for where-to-watch">
            <select className="field !w-auto !py-2" value={preferences.region ?? 'US'} onChange={(e) => setPreference('region', e.target.value)} aria-label="Streaming region">
              {['US', 'GB', 'CA', 'AU', 'IN', 'KR', 'JP', 'DE', 'FR', 'ES', 'IT', 'BR', 'MX', 'SG', 'PH', 'TH', 'ID', 'NL', 'SE'].map((c) => (
                <option key={c} value={c}>
                  {countryName(c)}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Hide unwatched episode details" hint="Titles, synopses, and stills stay hidden until you watch or tap">
            <Toggle on={preferences.hideUnwatchedEpisodeDetails !== false} onChange={(v) => setPreference('hideUnwatchedEpisodeDetails', v)} label="Hide unwatched episode details" />
          </Row>
          <Row label="Always show spoiler-marked notes" hint="Off keeps them blurred until tapped">
            <Toggle on={Boolean(preferences.revealSpoilers)} onChange={(v) => setPreference('revealSpoilers', v)} label="Always show spoilers" />
          </Row>
        </div>
      </section>

      <section aria-labelledby="people-h">
        <h2 id="people-h" className="section-title mb-3 flex items-center gap-2">
          <Users className="h-5 w-5 text-muted" aria-hidden /> Favorite people
        </h2>
        {(fav.data?.people ?? []).length === 0 ? (
          <p className="text-[14px] text-muted">Open an actor or director and tap “Add to favorite people”.</p>
        ) : (
          <ul className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {fav.data!.people.map((p) => (
              <li key={p.key} className="w-[92px] shrink-0">
                <Link href={`/person/${p.key}`} className="group block">
                  <Portrait path={p.profilePath} name={p.name} />
                  <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight group-hover:text-accent">{p.name}</p>
                  <p className="text-[12px] text-muted">{p.inLibrary} in library</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="data-h">
        <h2 id="data-h" className="section-title mb-3">Your data</h2>
        <div className="divide-y divide-line rounded-stub border border-line bg-surface">
          <Row label="Export everything (JSON)" hint="Library, ratings, notes, diary, progress, collections. Re-importable.">
            <a className="btn-quiet !px-3" href="/api/export?format=json" download>
              <Download className="h-4 w-4" aria-hidden /> JSON
            </a>
          </Row>
          <Row label="Export library (CSV)" hint="Common fields for spreadsheets">
            <a className="btn-quiet !px-3" href="/api/export?format=csv" download>
              <Download className="h-4 w-4" aria-hidden /> CSV
            </a>
          </Row>
          <Row label="Import" hint="From a CSV (Letterboxd, IMDb, MyDramaList, spreadsheets) or a WeekndBinge JSON export">
            <Link className="btn-quiet !px-3" href="/import">
              <Upload className="h-4 w-4" aria-hidden /> Import
            </Link>
          </Row>
        </div>
        <p className="mt-2 text-[12px] text-faint">Everything here is private to your account. Nothing is shared publicly, and private notes are never sent to an AI service.</p>
      </section>

      <section aria-labelledby="keys-h" className="hidden lg:block">
        <h2 id="keys-h" className="section-title mb-3 flex items-center gap-2">
          <Keyboard className="h-5 w-5 text-muted" aria-hidden /> Keyboard shortcuts
        </h2>
        <dl className="grid grid-cols-2 gap-2 text-[14px]">
          {[
            ['⌘K / Ctrl K', 'Command palette'],
            ['/', 'Search'],
            ['g then h', 'Home'],
            ['g then l', 'Library'],
            ['g then c', 'Collections'],
            ['g then d', 'Diary'],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center gap-3">
              <dt>
                <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 text-[12px]">{k}</kbd>
              </dt>
              <dd className="text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="space-y-2">
        <Link href="/about" className="flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-muted hover:text-ink">
          <Info className="h-4 w-4" aria-hidden /> About {APP_NAME}, data sources & credits
        </Link>
        <button className="flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-muted hover:text-ink" onClick={() => void signOut()}>
          <LogOut className="h-4 w-4" aria-hidden /> Sign out{pending.length ? ` (${pending.length} unsynced)` : ''}
        </button>
        <button className="flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-muted hover:text-danger" onClick={() => setDeleteOpen(true)}>
          <Trash2 className="h-4 w-4" aria-hidden /> Delete account and all data
        </button>
      </section>

      <Dialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete your account?"
        size="sm"
        description="This permanently deletes your library, ratings, notes, diary, collections, and sign-in. It can't be undone. Export first if you want a copy."
        footer={
          <>
            <button className="btn-ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </button>
            <button
              className="btn-danger"
              disabled={confirmText !== 'delete my library' || deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await api('/api/me', { method: 'DELETE', body: { confirm: confirmText } });
                  toast.success('Account deleted');
                  await signOut();
                } catch (err) {
                  toast.error((err as Error).message);
                  setDeleting(false);
                }
              }}
            >
              Delete forever
            </button>
          </>
        }
      >
        <a className="btn-quiet mb-4 w-full" href="/api/export?format=json" download>
          <Download className="h-4 w-4" aria-hidden /> Download a JSON export first
        </a>
        <label className="label" htmlFor="confirm-delete">
          Type <strong className="text-ink">delete my library</strong> to confirm
        </label>
        <input id="confirm-delete" className="field" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
      </Dialog>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium">{label}</p>
        {hint && <p className="text-[13px] text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-accent' : 'bg-line')}>
      <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-surface shadow transition-transform', on ? 'translate-x-[22px]' : 'translate-x-0.5')} />
    </button>
  );
}
