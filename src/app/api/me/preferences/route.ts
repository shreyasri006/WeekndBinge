import { z } from 'zod';
import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { withUser } from '@/server/db';

const prefsSchema = z
  .object({
    libraryView: z.enum(['grid', 'list']),
    librarySort: z.string().max(20),
    libraryDir: z.enum(['asc', 'desc']),
    density: z.enum(['comfortable', 'compact']),
    theme: z.enum(['system', 'light', 'dark']),
    region: z.string().regex(/^[A-Z]{2}$/),
    revealSpoilers: z.boolean(),
    hideUnwatchedEpisodeDetails: z.boolean(),
    aiOptIn: z.boolean(),
  })
  .partial()
  .strict();

export const PATCH = route(async (req) => {
  const user = await requireUser();
  const patch = prefsSchema.parse(await readJson(req));
  const [row] = await withUser(user.id, (tx) => tx<{ preferences: Record<string, unknown> }[]>`
    update profiles set preferences = preferences || ${tx.json(patch as never)} where id = ${user.id} returning preferences`);
  return { preferences: row.preferences };
});
