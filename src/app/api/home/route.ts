import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { getHome } from '@/server/insights';
import { requestToday } from '@/server/request';

export const GET = route(async (req) => {
  const user = await requireUser();
  return getHome(user.id, requestToday(req));
});
