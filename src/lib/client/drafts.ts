'use client';
import { keys, safeGet, safeRemove, safeSet } from './storage';

export interface Draft {
  body: string;
  baseVersion: number;
  updatedAt: string;
}

/** Local draft recovery: every keystroke is mirrored to device storage until the server confirms. */
export function readDraft(uid: string, entryId: string, field: string): Draft | null {
  const raw = safeGet(keys.draft(uid, entryId, field));
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Draft;
    return typeof d.body === 'string' && typeof d.baseVersion === 'number' ? d : null;
  } catch {
    return null;
  }
}

export function writeDraft(uid: string, entryId: string, field: string, body: string, baseVersion: number) {
  safeSet(keys.draft(uid, entryId, field), JSON.stringify({ body, baseVersion, updatedAt: new Date().toISOString() }));
}

export function clearDraft(uid: string, entryId: string, field: string) {
  safeRemove(keys.draft(uid, entryId, field));
}
