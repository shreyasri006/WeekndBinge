import { z } from 'zod';
import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { setEntryTags } from '@/server/library';

export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const { names } = z.object({ names: z.array(z.string().max(60)).max(50) }).parse(await readJson(req));
  return { tags: await setEntryTags(user.id, id, names) };
});
