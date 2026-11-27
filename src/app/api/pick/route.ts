import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { pickForMe, pickSchema } from '@/server/insights';

export const POST = route(async (req) => {
  const user = await requireUser();
  return pickForMe(user.id, pickSchema.parse(await readJson(req)));
});
