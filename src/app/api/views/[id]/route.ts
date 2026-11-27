import { route } from '@/server/http';
import { requireUser } from '@/server/auth';
import { deleteSavedView } from '@/server/personal';

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return deleteSavedView(user.id, id);
});
