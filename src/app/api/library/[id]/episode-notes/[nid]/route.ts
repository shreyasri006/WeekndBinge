import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { deleteEpisodeNote } from '@/server/progress';

export const DELETE = route<{ params: Promise<{ id: string; nid: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  const { id, nid } = await params;
  return { notes: await deleteEpisodeNote(user.id, id, nid) };
});
