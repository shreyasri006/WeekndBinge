import { route } from '@/server/http';
import { db } from '@/server/db';
import { authMode } from '@/server/auth';
import { tmdbConfigured } from '@/server/providers';

export const GET = route(async () => {
  let database = 'ok';
  try {
    await db()`select 1`;
  } catch {
    database = 'unreachable';
  }
  return { status: database === 'ok' ? 'ok' : 'degraded', database, auth: authMode(), metadata: tmdbConfigured() ? 'tmdb' : 'demo' };
});
