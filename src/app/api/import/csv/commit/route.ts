import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { commitCsvRows, csvCommitSchema } from '@/server/portability';

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireUser();
  return { results: await commitCsvRows(user.id, csvCommitSchema.parse(await readJson(req))) };
});
