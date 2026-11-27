import { route } from '@/server/http';
import { HttpError, requireUser } from '@/server/auth';
import { resolveTitleKey, ensureSeason } from '@/server/catalog';
import { seasonEpisodes } from '@/server/progress';
import { requestToday } from '@/server/request';
import { withUser } from '@/server/db';

export const GET = route<{ params: Promise<{ key: string; n: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { key, n } = await params;
  const seasonNumber = Number(n);
  if (!Number.isInteger(seasonNumber) || seasonNumber < 0) throw new HttpError(400, 'Invalid season.');
  const resolved = await resolveTitleKey(key);
  if (!resolved) throw new HttpError(404, 'Title not found.');
  // Make sure the user can see this title (manual titles are private).
  const visible = await withUser(user.id, (tx) => tx`select 1 from titles where id = ${resolved.titleId}`);
  if (!visible.length) throw new HttpError(404, 'Title not found.');
  let fetchError: string | null = null;
  try {
    const r = await ensureSeason(resolved.titleId, seasonNumber);
    fetchError = r.error;
  } catch (err) {
    fetchError = (err as { userMessage?: () => string })?.userMessage?.() ?? 'Episodes are unavailable right now.';
  }
  const data = await seasonEpisodes(user.id, resolved.titleId, seasonNumber, requestToday(req));
  return { ...data, seasonNumber, fetchError };
});
