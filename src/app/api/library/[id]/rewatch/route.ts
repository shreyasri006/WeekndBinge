import { z } from 'zod';
import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { startRewatch } from '@/server/progress';

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const input = z.object({ sessionId: z.string().uuid(), startedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }).parse(await readJson(req));
  return startRewatch(user.id, id, input);
});
