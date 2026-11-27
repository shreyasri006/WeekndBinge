import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Minimal browser globals for the client modules.
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  },
  window: globalThis,
});
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const { readDraft, writeDraft, clearDraft } = await import('@/lib/client/drafts');
const outbox = await import('@/lib/client/outbox');
const { clearAccountStorage, keys } = await import('@/lib/client/storage');

describe('local draft recovery', () => {
  beforeEach(() => store.clear());

  it('keeps an interrupted note edit until the server confirms it', () => {
    writeDraft('user-a', 'entry-1', 'notes', 'half-written thought', 3);
    // ...tab closes, browser restarts...
    const d = readDraft('user-a', 'entry-1', 'notes');
    expect(d?.body).toBe('half-written thought');
    expect(d?.baseVersion).toBe(3);
    clearDraft('user-a', 'entry-1', 'notes');
    expect(readDraft('user-a', 'entry-1', 'notes')).toBeNull();
  });

  it('scopes drafts to the account and clears them on sign-out', async () => {
    writeDraft('user-a', 'entry-1', 'notes', 'private to A', 0);
    expect(readDraft('user-b', 'entry-1', 'notes')).toBeNull();
    await clearAccountStorage('user-a');
    expect(readDraft('user-a', 'entry-1', 'notes')).toBeNull();
    expect([...store.keys()].some((k) => k.startsWith('stub:user-a:'))).toBe(false);
    expect(keys.cache('user-a')).toContain('user-a');
  });
});

describe('offline write queue', () => {
  beforeEach(async () => {
    await outbox.initOutbox('user-q');
    await outbox.discardOutbox();
  });

  it('queues writes while offline and replays them in order once online', async () => {
    await outbox.enqueue({ id: '1', url: '/api/library/e1', method: 'PATCH', body: { rating: 7 }, label: 'Rated 7', coalesceKey: 'entry:e1:rating' });
    await outbox.enqueue({ id: '2', url: '/api/library/e1', method: 'PATCH', body: { rating: 8.5 }, label: 'Rated 8.5', coalesceKey: 'entry:e1:rating' });
    await outbox.enqueue({ id: '3', url: '/api/library/e1/progress', method: 'POST', body: { episodeIds: ['x'], watched: true }, label: 'Episode' });
    // Repeated rating changes collapse to the latest one.
    expect(outbox.pendingOps().map((o) => o.id)).toEqual(['2', '3']);

    // First attempt: still offline.
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    let r = await outbox.flushOutbox();
    expect(r).toEqual({ sent: 0, remaining: 2 });

    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (url: string) => {
      calls.push(url);
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    r = await outbox.flushOutbox();
    expect(r).toEqual({ sent: 2, remaining: 0 });
    expect(calls).toEqual(['/api/library/e1', '/api/library/e1/progress']);
  });

  it('reports server rejections (e.g. a note conflict) instead of retrying forever', async () => {
    await outbox.enqueue({ id: 'c', url: '/api/library/e1/text', method: 'PUT', body: { field: 'notes', body: 'x', baseVersion: 1 }, label: 'Notes' });
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: 'changed', details: { version: 2 } }), { status: 409 })) as unknown as typeof fetch;
    const failures: number[] = [];
    await outbox.flushOutbox((f) => failures.push(f.status));
    expect(failures).toEqual([409]);
    expect(outbox.pendingOps()).toHaveLength(0);
  });
});
