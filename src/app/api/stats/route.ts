import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { getStats } from '@/server/insights';
import { requestToday } from '@/server/request';

export const GET = route(async (req) => {
  const user = await requireUser();
  const y = Number(new URL(req.url).searchParams.get('year'));
  return getStats(user.id, { year: Number.isInteger(y) && y > 1900 ? y : undefined, today: requestToday(req) });
});
