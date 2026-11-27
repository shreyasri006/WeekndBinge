import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { getPersonDetail } from '@/server/titles';
import { rateLimit } from '@/server/ratelimit';

export const GET = route<{ params: Promise<{ key: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  await rateLimit(`person:${user.id}`, 60, 60);
  const { key } = await params;
  return getPersonDetail(user.id, key);
});
