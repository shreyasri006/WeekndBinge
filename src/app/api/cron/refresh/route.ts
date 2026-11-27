import { route } from '@/server/http';
import { HttpError } from '@/server/auth';
import { db } from '@/server/db';
import { ensureProviderTitle, ensureAllSeasons, TITLE_MAX_AGE_MS } from '@/server/catalog';
import { isProviderId } from '@/server/providers';

export const maxDuration = 60;

/**
 * Bounded background refresh for titles that are in someone's library. Run by Vercel Cron
 * (see vercel.json) with CRON_SECRET. Refreshes at most 25 stale titles per run.
 */
export const GET = route(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  const cutoff = new Date(Date.now() - TITLE_MAX_AGE_MS).toISOString();
  const stale = await db()<{ id: string; kind: 'movie' | 'tv'; provider: string; external_id: string; status: string | null }[]>`
    select t.id, t.kind, ti.provider, ti.external_id, t.production_status as status
    from titles t join title_identities ti on ti.title_id = t.id and ti.is_primary
    where t.source <> 'manual' and (t.details_fetched_at is null or t.details_fetched_at < ${cutoff})
      and exists (select 1 from library_entries le where le.title_id = t.id)
      and (t.refresh_failed_at is null or t.refresh_failed_at < now() - interval '6 hours')
    order by t.details_fetched_at nulls first limit 25`;
  let refreshed = 0;
  let failed = 0;
  for (const t of stale) {
    if (!isProviderId(t.provider)) continue;
    const r = await ensureProviderTitle(t.provider, t.kind, t.external_id, { force: true }).catch(() => null);
    if (!r || r.stale) failed++;
    else {
      refreshed++;
      if (t.kind === 'tv' && t.status !== 'Ended') await ensureAllSeasons(t.id, 2).catch(() => {});
    }
  }
  return { checked: stale.length, refreshed, failed };
});
