import { cookies } from 'next/headers';
import { route } from '@/server/http';
import { DEMO_COOKIE, authMode, supabaseServer } from '@/server/auth';

export const POST = route(async () => {
  if (authMode() === 'supabase') {
    const sb = await supabaseServer();
    await sb.auth.signOut();
  }
  (await cookies()).delete(DEMO_COOKIE);
  return { ok: true };
});
