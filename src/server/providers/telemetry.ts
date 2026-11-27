import 'server-only';
import { log } from '../log';

let writes = 0;

/** Best-effort provenance log of provider calls. Never blocks or fails the caller. */
export function recordProviderRequest(
  provider: string,
  resource: string,
  statusCode: number | null,
  ok: boolean,
  error: string | null,
  durationMs: number,
) {
  if (!ok) log.warn('provider request failed', { provider, resource, statusCode, error, durationMs });
  if (!process.env.DATABASE_URL || process.env.STUB_DISABLE_PROVIDER_LOG === 'true') return;
  void (async () => {
    try {
      const { db } = await import('../db');
      const sql = db();
      await sql`insert into provider_requests (provider, resource, status_code, ok, error, duration_ms)
                values (${provider}, ${resource.slice(0, 200)}, ${statusCode}, ${ok}, ${error}, ${durationMs})`;
      if (++writes % 200 === 0) {
        await sql`delete from provider_requests where created_at < now() - interval '14 days'`;
      }
    } catch {
      // Logging must never break a request.
    }
  })();
}
