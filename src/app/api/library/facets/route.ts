import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { libraryFacets } from '@/server/library';

export const GET = route(async () => {
  const user = await requireUser();
  return libraryFacets(user.id);
});
