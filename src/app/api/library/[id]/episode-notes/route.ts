import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { episodeNoteSchema, upsertEpisodeNote } from '@/server/progress';

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  return { notes: await upsertEpisodeNote(user.id, id, episodeNoteSchema.parse(await readJson(req))) };
});
