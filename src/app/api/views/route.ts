import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { createSavedView, listSavedViews, savedViewSchema } from '@/server/personal';

export const GET = route(async () => {
  const user = await requireUser();
  return { views: await listSavedViews(user.id) };
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const input = savedViewSchema.parse(await readJson(req));
  return createSavedView(user.id, { name: input.name, filters: input.filters as Record<string, unknown> });
});
