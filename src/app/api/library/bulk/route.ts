import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { bulkSchema, bulkUpdate } from '@/server/library';

export const POST = route(async (req) => {
  const user = await requireUser();
  return bulkUpdate(user.id, bulkSchema.parse(await readJson(req)));
});
