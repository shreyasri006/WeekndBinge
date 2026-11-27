import { route } from '@/server/http';
import { HttpError, requireUser } from '@/server/auth';
import { resolveTitleKey } from '@/server/catalog';
import { getTitleDetail } from '@/server/titles';
import { rateLimit } from '@/server/ratelimit';
import { requestToday } from '@/server/request';

export const GET = route<{ params: Promise<{ key: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { key } = await params;
  await rateLimit(`title:${user.id}`, 120, 60);
  const resolved = await resolveTitleKey(key, { force: new URL(req.url).searchParams.get('refresh') === '1' });
  if (!resolved) throw new HttpError(404, 'Title not found.');
  const detail = await getTitleDetail(user.id, resolved.titleId, requestToday(req));
  return { ...detail, stale: resolved.stale, refreshError: resolved.refreshError };
});
