import { z } from 'zod';
import { cookies } from 'next/headers';
import { route, readJson } from '@/server/http';
import { DEMO_COOKIE, demoSignIn, signDemoSession } from '@/server/auth';

/** Demo-mode sign in (no password). Disabled whenever Supabase is configured or in production. */
export const POST = route(async (req) => {
  const { email } = z.object({ email: z.string().trim().email().max(200) }).parse(await readJson(req));
  const user = await demoSignIn(email);
  (await cookies()).set(DEMO_COOKIE, signDemoSession(user.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 90,
  });
  return { user: { id: user.id, email: user.email } };
});
