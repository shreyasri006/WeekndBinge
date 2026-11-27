'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { get, set, del } from 'idb-keyval';
import { Toaster, toast } from 'sonner';
import { api, ApiError, NetworkError } from '@/lib/client/api';
import { enqueue, flushOutbox, initOutbox, subscribeOutbox, type OutboxOp } from '@/lib/client/outbox';
import { clearAccountStorage, keys, safeGet, safeSet } from '@/lib/client/storage';

export interface SessionInfo {
  user: { id: string; email: string | null };
  mode: { auth: 'supabase' | 'demo' | 'unconfigured'; metadata: 'tmdb' | 'demo' };
}

export interface Preferences {
  libraryView?: 'grid' | 'list';
  librarySort?: string;
  libraryDir?: 'asc' | 'desc';
  density?: 'comfortable' | 'compact';
  theme?: 'system' | 'light' | 'dark';
  region?: string;
  revealSpoilers?: boolean;
  hideUnwatchedEpisodeDetails?: boolean;
}

interface Ctx extends SessionInfo {
  online: boolean;
  pending: OutboxOp[];
  preferences: Preferences;
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  write: (op: WriteOp) => Promise<{ ok: boolean; queued: boolean; data?: unknown }>;
  signOut: () => Promise<void>;
}

export interface WriteOp {
  url: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  label: string;
  coalesceKey?: string;
  offline?: boolean; // whether this write may be queued while offline (default true)
  onRollback?: () => void;
  silent?: boolean;
}

const SessionCtx = createContext<Ctx | null>(null);

export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error('useSession outside provider');
  return c;
}

const PERSISTED_ROOTS = new Set(['library', 'title', 'home', 'collections', 'facets', 'me', 'tags', 'diary', 'season', 'views']);

export function Providers({ session, children }: { session: SessionInfo; children: React.ReactNode }) {
  const uid = session.user.id;
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 1000 * 60 * 60 * 24 * 7,
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
            refetchOnWindowFocus: true,
            networkMode: 'offlineFirst',
          },
          mutations: { networkMode: 'always' },
        },
      }),
  );

  const persister = useMemo(
    () =>
      createAsyncStoragePersister({
        key: keys.cache(uid),
        storage: {
          getItem: async (k) => ((await get(k).catch(() => null)) as string | null) ?? null,
          setItem: async (k, v) => {
            await set(k, v).catch(() => {});
          },
          removeItem: async (k) => {
            await del(k).catch(() => {});
          },
        },
        throttleTime: 1500,
      }),
    [uid],
  );

  // A different account on this device: wipe the previous account's private caches first.
  useEffect(() => {
    const last = safeGet(keys.lastUser);
    if (last && last !== uid) void clearAccountStorage(last);
    safeSet(keys.lastUser, uid);
  }, [uid]);

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: 1000 * 60 * 60 * 24 * 14,
        buster: `v1-${uid}`,
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.status === 'success' && PERSISTED_ROOTS.has(String(q.queryKey[0])),
        },
      }}
    >
      <SessionInner session={session}>{children}</SessionInner>
      <Toaster
        position="bottom-center"
        offset={88}
        toastOptions={{
          classNames: {
            toast: '!bg-surface !text-ink !border !border-line !rounded-stub !shadow-pop !font-sans',
            description: '!text-muted',
            actionButton: '!bg-accent !text-accent-ink !rounded-full !font-semibold',
          },
        }}
      />
    </PersistQueryClientProvider>
  );
}

function SessionInner({ session, children }: { session: SessionInfo; children: React.ReactNode }) {
  const qc = useQueryClient();
  const uid = session.user.id;
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<OutboxOp[]>([]);
  const [preferences, setPreferences] = useState<Preferences>({});
  const flushingRef = useRef(false);

  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      const { sent } = await flushOutbox((f) => {
        if (f.status === 409) {
          toast.error(`“${f.op.label}” conflicted with a newer edit from another device.`, {
            description: 'Your offline text is kept as a draft on this device. Open the title to choose a version.',
            duration: 10000,
          });
        } else {
          toast.error(`Couldn't sync “${f.op.label}”`, { description: f.message });
        }
      });
      if (sent) {
        toast.success(`Synced ${sent} change${sent === 1 ? '' : 's'}`);
        await qc.invalidateQueries();
      }
    } finally {
      flushingRef.current = false;
    }
  }, [qc]);

  useEffect(() => {
    void initOutbox(uid).then(() => {
      if (navigator.onLine) void flush();
    });
    return subscribeOutbox(setPending);
  }, [uid, flush]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => {
      setOnline(true);
      void flush();
    };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    const timer = setInterval(() => {
      if (navigator.onLine) void flush();
    }, 30_000);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
      clearInterval(timer);
    };
  }, [flush]);

  // Preferences come from the server (synced across devices) and are cached locally.
  useEffect(() => {
    const cached = safeGet(`stub:${uid}:prefs`);
    if (cached) {
      try {
        setPreferences(JSON.parse(cached));
      } catch {
        /* ignore */
      }
    }
    api<{ preferences: Preferences }>('/api/me')
      .then((r) => {
        setPreferences(r.preferences ?? {});
        safeSet(`stub:${uid}:prefs`, JSON.stringify(r.preferences ?? {}));
      })
      .catch(() => {});
  }, [uid]);

  // Theme.
  useEffect(() => {
    const t = preferences.theme ?? 'system';
    const root = document.documentElement;
    if (t === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', t);
    try {
      localStorage.setItem('stub:theme', t);
    } catch {
      /* ignore */
    }
  }, [preferences.theme]);

  // Service worker (installable PWA, cached shell and artwork).
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
  }, []);

  const write = useCallback<Ctx['write']>(
    async (op) => {
      try {
        const data = await api(op.url, { method: op.method, body: op.body });
        return { ok: true, queued: false, data };
      } catch (err) {
        if (err instanceof NetworkError && op.offline !== false) {
          await enqueue({ id: crypto.randomUUID(), url: op.url, method: op.method, body: op.body, label: op.label, coalesceKey: op.coalesceKey });
          if (!op.silent) toast(`Saved on this device`, { description: `“${op.label}” will sync when you're back online.` });
          return { ok: true, queued: true };
        }
        op.onRollback?.();
        toast.error(err instanceof ApiError ? err.message : err instanceof NetworkError ? "You're offline and this change can't be queued." : 'Something went wrong.');
        return { ok: false, queued: false };
      }
    },
    [],
  );

  const setPreference = useCallback<Ctx['setPreference']>(
    (key, value) => {
      setPreferences((p) => {
        const next = { ...p, [key]: value };
        safeSet(`stub:${uid}:prefs`, JSON.stringify(next));
        return next;
      });
      void write({ url: '/api/me/preferences', method: 'PATCH', body: { [key]: value }, label: 'Preference', coalesceKey: `pref:${key}`, silent: true });
    },
    [uid, write],
  );

  const signOut = useCallback(async () => {
    if (pending.length && !window.confirm(`${pending.length} change${pending.length === 1 ? ' has' : 's have'} not synced yet and will be lost if you sign out. Sign out anyway?`)) {
      return;
    }
    await api('/api/auth/signout', { method: 'POST' }).catch(() => {});
    qc.clear();
    await clearAccountStorage(uid);
    window.location.href = '/login';
  }, [pending.length, qc, uid]);

  const value = useMemo<Ctx>(
    () => ({ ...session, online, pending, preferences, setPreference, write, signOut }),
    [session, online, pending, preferences, setPreference, write, signOut],
  );
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}
