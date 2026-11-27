import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { setFavoritePerson } from '@/server/personal';

export const PUT = route<{ params: Promise<{ key: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { key } = await params;
  const body = await readJson<{ favorite?: boolean }>(req);
  return setFavoritePerson(user.id, key, Boolean(body.favorite));
});
