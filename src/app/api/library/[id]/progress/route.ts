import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { markEpisodes, markSchema } from '@/server/progress';

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const input = markSchema.parse(await readJson(req));
  return markEpisodes(user.id, id, { ...input, today: input.today ?? req.headers.get('x-local-date') ?? undefined });
});
