import { z } from 'zod';
import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { linkManualEntry } from '@/server/personal';

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser();
  const { id } = await params;
  const input = z.object({ titleKey: z.string().max(120), discardUnmatched: z.boolean().optional() }).parse(await readJson(req));
  return linkManualEntry(user.id, id, input.titleKey, { discardUnmatched: input.discardUnmatched });
});
