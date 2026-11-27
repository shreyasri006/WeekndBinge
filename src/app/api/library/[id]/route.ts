import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { entryPatchSchema, updateEntry } from '@/server/library';
import { deleteEntryWithSnapshot } from '@/server/portability';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const patch = entryPatchSchema.parse(await readJson(req));
  return { entry: await updateEntry(user.id, id, patch) };
});

/** Removes the entry and returns a snapshot the client can send to /api/library/restore to undo. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return { snapshot: await deleteEntryWithSnapshot(user.id, id) };
});
