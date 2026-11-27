import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { listFavoritePeople } from '@/server/personal';

export const GET = route(async () => {
  const user = await requireUser();
  return { people: await listFavoritePeople(user.id) };
});
