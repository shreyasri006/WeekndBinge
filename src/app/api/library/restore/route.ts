import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { importEntries } from '@/server/portability';

export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await readJson<{ snapshot?: unknown }>(req);
  const [result] = await importEntries(user.id, [body.snapshot], 'merge');
  return { result };
});
