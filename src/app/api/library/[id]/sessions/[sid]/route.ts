import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { deleteSession } from '@/server/progress';

export const DELETE = route<{ params: Promise<{ id: string; sid: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  const { id, sid } = await params;
  return { sessions: await deleteSession(user.id, id, sid) };
});
