'use client';
import { get, set } from 'idb-keyval';
import { api, ApiError, NetworkError } from './api';
import { keys } from './storage';

// Offline write queue. Each operation is an idempotent request (natural keys or client-generated
// ids on the server), so replaying after a dropped connection can't create duplicates.

export interface OutboxOp {
  id: string;
  url: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  label: string;
  createdAt: string;
  attempts: number;
  coalesceKey?: string; // newer ops with the same key replace older ones (e.g. repeated rating changes)
}

export interface OutboxFailure {
  op: OutboxOp;
  status: number;
  message: string;
  details?: unknown;
}

type Listener = (ops: OutboxOp[]) => void;
const listeners = new Set<Listener>();
let current: OutboxOp[] = [];
let uid: string | null = null;
let flushing = false;

async function load(): Promise<OutboxOp[]> {
  if (!uid) return [];
  try {
    return ((await get(keys.outbox(uid))) as OutboxOp[] | undefined) ?? [];
  } catch {
    return current;
  }
}

async function save(ops: OutboxOp[]) {
  current = ops;
  listeners.forEach((l) => l(ops));
  if (!uid) return;
  try {
    await set(keys.outbox(uid), ops);
  } catch {
    /* IndexedDB unavailable: queue stays in memory for this tab */
  }
}

export async function initOutbox(userId: string) {
  uid = userId;
  current = await load();
  listeners.forEach((l) => l(current));
}

export function subscribeOutbox(l: Listener) {
  listeners.add(l);
  l(current);
  return () => {
    listeners.delete(l);
  };
}

export function pendingOps() {
  return current;
}

export async function enqueue(op: Omit<OutboxOp, 'createdAt' | 'attempts'>) {
  const ops = (await load()).filter((o) => !(op.coalesceKey && o.coalesceKey === op.coalesceKey));
  ops.push({ ...op, createdAt: new Date().toISOString(), attempts: 0 });
  await save(ops);
}

/** Replay queued writes in order. Stops at the first network error; reports server rejections. */
export async function flushOutbox(onFailure?: (f: OutboxFailure) => void): Promise<{ sent: number; remaining: number }> {
  if (flushing || !uid) return { sent: 0, remaining: current.length };
  flushing = true;
  let sent = 0;
  try {
    let ops = await load();
    while (ops.length) {
      const op = ops[0];
      try {
        await api(op.url, { method: op.method, body: op.body });
        sent++;
        ops = ops.slice(1);
        await save(ops);
      } catch (err) {
        if (err instanceof NetworkError) break;
        if (err instanceof ApiError && (err.status === 429 || err.status >= 500) && op.attempts < 5) {
          ops = [{ ...op, attempts: op.attempts + 1 }, ...ops.slice(1)];
          await save(ops);
          break;
        }
        // Conflict or validation failure: drop from the queue and let the UI explain.
        ops = ops.slice(1);
        await save(ops);
        onFailure?.({ op, status: err instanceof ApiError ? err.status : 0, message: (err as Error).message, details: err instanceof ApiError ? err.details : undefined });
      }
    }
    return { sent, remaining: ops.length };
  } finally {
    flushing = false;
  }
}

export async function discardOutbox() {
  await save([]);
}
