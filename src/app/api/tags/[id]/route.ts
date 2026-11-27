import { z } from 'zod';
import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { deleteTag, renameTag } from '@/server/personal';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const { name } = z.object({ name: z.string().trim().min(1).max(60) }).parse(await readJson(req));
  return renameTag(user.id, id, name);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return deleteTag(user.id, id);
});
