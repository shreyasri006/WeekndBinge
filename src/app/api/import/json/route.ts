import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { importChunkSchema, importEntries, importMeta } from '@/server/portability';
import { rateLimit } from '@/server/ratelimit';

export const maxDuration = 60;

/** Import one chunk (≤50 entries) of a WeekndBinge JSON export. The client sends chunks sequentially. */
export const POST = route(async (req) => {
  const user = await requireUser();
  await rateLimit(`import:${user.id}`, 400, 600);
  const body = importChunkSchema.parse(await readJson(req));
  if (body.meta) await importMeta(user.id, body.meta);
  const offset = Number(new URL(req.url).searchParams.get('offset') ?? 0) || 0;
  return { results: await importEntries(user.id, body.entries, body.mode, offset) };
});
