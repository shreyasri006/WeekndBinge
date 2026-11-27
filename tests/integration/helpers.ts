import { db } from '@/server/db';
import { ensureProviderTitle, ensureAllSeasons } from '@/server/catalog';
import { saveEntry } from '@/server/library';

export async function createUser(email: string): Promise<string> {
  const [row] = await db()<{ id: string }[]>`
    insert into auth.users (email) values (${email}) on conflict (email) do update set email = excluded.email returning id`;
  await db()`insert into profiles (id) values (${row.id}) on conflict do nothing`;
  return row.id;
}

/** Ingest a demo fixture title (clearly labeled sample data) and return its catalog id. */
export async function demoTitle(mediaType: 'movie' | 'tv', id: string): Promise<string> {
  const r = await ensureProviderTitle('demo', mediaType, id);
  if (mediaType === 'tv') await ensureAllSeasons(r.titleId);
  return r.titleId;
}

export async function save(userId: string, mediaType: 'movie' | 'tv', id: string, status?: import('@/lib/config').WatchStatus) {
  const titleId = await demoTitle(mediaType, id);
  const { entry } = await saveEntry(userId, titleId, { status });
  return { titleId, entryId: entry.id };
}

export const TODAY = new Date().toISOString().slice(0, 10);
