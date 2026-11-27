import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { collectionSchema, createCollection, listCollections } from '@/server/personal';

export const GET = route(async () => {
  const user = await requireUser();
  return { collections: await listCollections(user.id) };
});

export const POST = route(async (req) => {
  const user = await requireUser();
  return createCollection(user.id, collectionSchema.parse(await readJson(req)));
});
