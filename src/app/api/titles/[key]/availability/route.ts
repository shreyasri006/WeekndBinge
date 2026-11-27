import { route } from '@/server/http';
import { HttpError, requireUser } from '@/server/auth';
import { resolveTitleKey } from '@/server/catalog';
import { getAvailability } from '@/server/titles';

export const GET = route<{ params: Promise<{ key: string }> }>(async (req, { params }) => {
  await requireUser();
  const { key } = await params;
  const region = (new URL(req.url).searchParams.get('region') ?? 'US').toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) throw new HttpError(400, 'Invalid region.');
  const resolved = await resolveTitleKey(key);
  if (!resolved) throw new HttpError(404, 'Title not found.');
  return { availability: await getAvailability(resolved.titleId, region) };
});
