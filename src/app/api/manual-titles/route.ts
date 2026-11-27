import { route, readJson } from '@/server/http';
import { requireUser } from '@/server/auth';
import { createManualTitle, manualTitleSchema } from '@/server/personal';
import { saveEntry } from '@/server/library';
import { STATUSES } from '@/lib/config';
import { z } from 'zod';

export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await readJson<Record<string, unknown>>(req);
  const input = manualTitleSchema.parse(body);
  const status = z.enum(STATUSES).optional().parse(body.status);
  const { titleId } = await createManualTitle(user.id, input);
  const { entry } = await saveEntry(user.id, titleId, { status });
  return { titleId, entry, key: titleId };
});
