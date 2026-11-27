'use client';

// Every private key is scoped to the signed-in account so data never leaks between accounts
// sharing a device. clearAccountStorage() runs on sign-out.

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage full or blocked */
  }
}

export function safeRemove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const keys = {
  draft: (uid: string, entryId: string, field: string) => `stub:${uid}:draft:${entryId}:${field}`,
  recent: (uid: string) => `stub:${uid}:recent-searches`,
  libraryUi: (uid: string) => `stub:${uid}:library-ui`,
  cache: (uid: string) => `stub-cache-${uid}`,
  outbox: (uid: string) => `stub-outbox-${uid}`,
  lastUser: 'stub:last-user',
};

export function listAccountKeys(uid: string): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`stub:${uid}:`)) out.push(k);
    }
  } catch {
    /* ignore */
  }
  return out;
}

export async function clearAccountStorage(uid: string) {
  for (const k of listAccountKeys(uid)) safeRemove(k);
  try {
    const { del } = await import('idb-keyval');
    await del(keys.cache(uid));
    await del(keys.outbox(uid));
  } catch {
    /* ignore */
  }
  try {
    if ('caches' in window) {
      for (const name of await caches.keys()) {
        if (name.startsWith('stub-pages') || name.startsWith('stub-images')) await caches.delete(name);
      }
    }
    navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_PRIVATE' });
  } catch {
    /* ignore */
  }
}
