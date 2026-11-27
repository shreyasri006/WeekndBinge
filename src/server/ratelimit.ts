import 'server-only';
import { db } from './db';
import { HttpError } from './auth';

/**
 * Fixed-window rate limit stored in Postgres so it holds across serverless instances.
 * Used on endpoints that fan out to the metadata provider (search, title ingestion, imports).
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  if (process.env.STUB_DISABLE_RATE_LIMIT === 'true') return;
  const windowStart = new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000).toISOString();
  const [row] = await db()<{ count: number }[]>`
    insert into rate_limits (key, window_start, count) values (${key}, ${windowStart}, 1)
    on conflict (key, window_start) do update set count = rate_limits.count + 1
    returning count`;
  if (Math.random() < 0.01) {
    void db()`delete from rate_limits where window_start < now() - interval '1 hour'`.catch(() => {});
  }
  if (row.count > limit) {
    throw new HttpError(429, 'Too many requests. Wait a few seconds and try again.');
  }
}
