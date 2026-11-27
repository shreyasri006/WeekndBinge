import { z } from 'zod';
import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { searchEverything, searchLibraryTitles } from '@/server/search';

const schema = z.object({
  q: z.string().trim().min(1).max(200),
  type: z.enum(['multi', 'movie', 'tv', 'person']).default('multi'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export const GET = route(async (req) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const { q, type, page } = schema.parse(Object.fromEntries(url.searchParams));
  const [remote, library] = await Promise.all([
    searchEverything(user.id, q, type, page),
    page === 1 && type !== 'person' ? searchLibraryTitles(user.id, q) : Promise.resolve([]),
  ]);
  return { ...remote, library };
});
