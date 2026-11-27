import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { sessionSchema, upsertSession } from '@/server/progress';

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return { sessions: await upsertSession(user.id, id, sessionSchema.parse(await readJson(req))) };
});
