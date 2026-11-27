import { z } from 'zod';
import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { setEntryCollections } from '@/server/library';

export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const { ids } = z.object({ ids: z.array(z.string().uuid()).max(100) }).parse(await readJson(req));
  return { collections: await setEntryCollections(user.id, id, ids) };
});
