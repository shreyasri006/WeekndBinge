import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { listTags } from '@/server/personal';

export const GET = route(async () => {
  const user = await requireUser();
  return { tags: await listTags(user.id) };
});
