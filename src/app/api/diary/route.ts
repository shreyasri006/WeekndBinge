import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { getDiary } from '@/server/personal';

export const GET = route(async (req) => {
  const user = await requireUser();
  const y = Number(new URL(req.url).searchParams.get('year'));
  return getDiary(user.id, { year: Number.isInteger(y) && y > 1900 ? y : undefined });
});
