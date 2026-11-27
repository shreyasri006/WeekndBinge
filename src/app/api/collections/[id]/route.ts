import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { collectionSchema, deleteCollection, updateCollection } from '@/server/personal';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return updateCollection(user.id, id, collectionSchema.partial().parse(await readJson(req)));
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return deleteCollection(user.id, id);
});
