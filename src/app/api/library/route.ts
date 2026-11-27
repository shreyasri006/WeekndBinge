import { z } from 'zod';
import { after } from 'next/server';
import { route, readJson } from '@/server/http';
import { HttpError, requireUser } from '@/server/auth';
import { parseFilters } from '@/lib/filters';
import { STATUSES } from '@/lib/config';
import { listLibrary, saveEntry } from '@/server/library';
import { ensureAllSeasons, resolveTitleKey } from '@/server/catalog';
import { requestToday } from '@/server/request';
import { rateLimit } from '@/server/ratelimit';
import { log } from '@/server/log';

export const GET = route(async (req) => {
  const user = await requireUser();
  const filters = parseFilters(new URL(req.url).searchParams);
  return listLibrary(user.id, filters, requestToday(req));
});

const saveSchema = z.object({ titleKey: z.string().min(1).max(120), status: z.enum(STATUSES).optional() });

/** Save a title. Idempotent: saving an already-saved title returns the existing entry. */
export const POST = route(async (req) => {
  const user = await requireUser();
  const { titleKey, status } = saveSchema.parse(await readJson(req));
  await rateLimit(`save:${user.id}`, 120, 60);
  const resolved = await resolveTitleKey(titleKey);
  if (!resolved) throw new HttpError(404, 'Title not found.');
  const result = await saveEntry(user.id, resolved.titleId, { status });
  // Warm episode lists in the background so progress tracking is ready.
  after(async () => {
    try {
      await ensureAllSeasons(resolved.titleId);
    } catch (err) {
      log.warn('background season warmup failed', { err });
    }
  });
  return { entry: result.entry, created: result.created };
});
