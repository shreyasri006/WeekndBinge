import { beforeAll, describe, expect, it } from 'vitest';
import { db, withUser } from '@/server/db';
import { listLibrary, saveText, updateEntry, setEntryTags } from '@/server/library';
import { markEpisodes } from '@/server/progress';
import { createManualTitle } from '@/server/personal';
import { exportAll } from '@/server/portability';
import { parseFilters } from '@/lib/filters';
import { createUser, save, TODAY } from './helpers';

let a: string;
let b: string;
let aEntry: string;

describe('account isolation', () => {
  beforeAll(async () => {
    a = await createUser('iso-a@example.com');
    b = await createUser('iso-b@example.com');
    ({ entryId: aEntry } = await save(a, 'movie', 'kr-parasite'));
    await saveText(a, aEntry, { field: 'notes', body: 'A private memory about the stairs scene', baseVersion: 0 });
  });

  it("another account's library and search never include my titles or notes", async () => {
    const lib = await listLibrary(b, parseFilters({ q: 'stairs' }), TODAY);
    expect(lib.total).toBe(0);
    const all = await listLibrary(b, parseFilters({}), TODAY);
    expect(all.items.find((i) => i.entryId === aEntry)).toBeUndefined();
    const exported = await exportAll(b, null);
    expect(JSON.stringify(exported)).not.toContain('stairs');
  });

  it('row-level security hides my rows even from unfiltered SQL run as another user', async () => {
    const rows = await withUser(b, (tx) => tx`select id, notes from library_entries`);
    expect(rows).toHaveLength(0);
    const updated = await withUser(b, (tx) => tx`update library_entries set notes = 'hacked' returning id`);
    expect(updated).toHaveLength(0);
    const own = await withUser(a, (tx) => tx<{ notes: string }[]>`select notes from library_entries where id = ${aEntry}`);
    expect(own[0].notes).toContain('stairs');
  });

  it('API-level writes to someone else’s entry are refused', async () => {
    await expect(updateEntry(b, aEntry, { rating: 1 })).rejects.toMatchObject({ status: 404 });
    await expect(saveText(b, aEntry, { field: 'notes', body: 'x', baseVersion: 1, force: true })).rejects.toMatchObject({ status: 404 });
    await expect(setEntryTags(b, aEntry, ['x'])).rejects.toMatchObject({ status: 404 });
    await expect(markEpisodes(b, aEntry, { episodeIds: ['00000000-0000-0000-0000-000000000000'], watched: true })).rejects.toMatchObject({ status: 404 });
  });

  it('RLS blocks inserting rows that point at another user’s entry', async () => {
    await expect(
      withUser(b, (tx) => tx`insert into watch_sessions (user_id, entry_id) values (${b}, ${aEntry})`),
    ).rejects.toMatchObject({ code: '42501' });
    const [t] = await db()<{ title_id: string }[]>`select title_id from library_entries where id = ${aEntry}`;
    await expect(
      withUser(b, (tx) => tx`insert into library_entries (user_id, title_id) values (${a}, ${t.title_id})`),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('manual titles are private to their creator', async () => {
    const { titleId } = await createManualTitle(a, { kind: 'movie', title: 'Home video of grandma', year: 1998 });
    const seenByB = await withUser(b, (tx) => tx`select id from titles where id = ${titleId}`);
    const seenByA = await withUser(a, (tx) => tx`select id from titles where id = ${titleId}`);
    expect(seenByB).toHaveLength(0);
    expect(seenByA).toHaveLength(1);
  });

  it('catalog tables cannot be modified by signed-in users directly', async () => {
    await expect(withUser(b, (tx) => tx`update titles set display_title = 'x'`)).rejects.toMatchObject({ code: '42501' });
  });
});
