import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { saveText, textSchema } from '@/server/library';

export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return saveText(user.id, id, textSchema.parse(await readJson(req)));
});
