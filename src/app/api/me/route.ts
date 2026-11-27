import { route, readJson } from '@/server/http';
import { authMode, requireUser, supabaseServer } from '@/server/auth';
import { withUser } from '@/server/db';
import { tmdbConfigured } from '@/server/providers';
import { deleteAccountData } from '@/server/portability';
import { HttpError } from '@/server/auth';
import { cookies } from 'next/headers';
import { DEMO_COOKIE } from '@/server/auth';

export const GET = route(async () => {
  const user = await requireUser();
  const [profile] = await withUser(user.id, (tx) => tx<{ display_name: string | null; preferences: Record<string, unknown> }[]>`
    select display_name, preferences from profiles where id = ${user.id}`);
  return {
    user: { id: user.id, email: user.email, displayName: profile?.display_name ?? null },
    preferences: profile?.preferences ?? {},
    mode: { auth: authMode(), metadata: tmdbConfigured() ? 'tmdb' : 'demo' },
  };
});

export const PATCH = route(async (req) => {
  const user = await requireUser();
  const body = await readJson<{ displayName?: string | null }>(req);
  const name = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 60) || null : null;
  await withUser(user.id, (tx) => tx`update profiles set display_name = ${name} where id = ${user.id}`);
  return { ok: true };
});

/** Permanently delete the account and every personal record. Requires typing the confirmation phrase. */
export const DELETE = route(async (req) => {
  const user = await requireUser();
  const body = await readJson<{ confirm?: string }>(req);
  if (body.confirm !== 'delete my library') throw new HttpError(400, 'Type the confirmation phrase to delete your account.');
  if (authMode() === 'supabase' && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = await import('@supabase/supabase-js');
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    await deleteAccountData(user.id).catch(() => {});
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw new HttpError(500, 'Your data was deleted, but the sign-in record could not be removed. Try again.');
    const sb = await supabaseServer();
    await sb.auth.signOut();
  } else {
    await deleteAccountData(user.id);
    (await cookies()).delete(DEMO_COOKIE);
  }
  return { ok: true };
});
