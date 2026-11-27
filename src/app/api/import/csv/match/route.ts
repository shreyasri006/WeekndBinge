import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { csvMatchSchema, matchCsvRows } from '@/server/portability';
import { rateLimit } from '@/server/ratelimit';

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireUser();
  await rateLimit(`import:${user.id}`, 400, 600);
  const { rows } = csvMatchSchema.parse(await readJson(req));
  return { matches: await matchCsvRows(user.id, rows) };
});
