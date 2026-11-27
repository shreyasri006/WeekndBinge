import 'server-only';
import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { db } from './db';

export interface SessionUser {
  id: string;
  email: string | null;
}

export const DEMO_COOKIE = 'stub_demo_session';

export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** Demo mode: no Supabase configured. Disabled in production builds unless explicitly allowed. */
export function demoMode(): boolean {
  if (supabaseConfigured()) return false;
  return process.env.NODE_ENV !== 'production' || process.env.STUB_ALLOW_DEMO === 'true';
}

export function authMode(): 'supabase' | 'demo' | 'unconfigured' {
  if (supabaseConfigured()) return 'supabase';
  return demoMode() ? 'demo' : 'unconfigured';
}

function demoSecret(): string {
  return process.env.STUB_DEMO_SECRET || 'stub-demo-only-secret';
}

export function signDemoSession(userId: string): string {
  const mac = createHmac('sha256', demoSecret()).update(userId).digest('base64url');
  return `${userId}.${mac}`;
}

export function verifyDemoSession(value: string | undefined): string | null {
  if (!value) return null;
  const [id, mac] = value.split('.');
  if (!id || !mac || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const expected = createHmac('sha256', demoSecret()).update(id).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return id;
}

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // Called from a Server Component; middleware refreshes the session instead.
          }
        },
      },
    },
  );
}

const ensured = new Set<string>();

async function ensureProfile(user: SessionUser) {
  if (ensured.has(user.id)) return;
  await db()`insert into profiles (id) values (${user.id}) on conflict (id) do nothing`;
  ensured.add(user.id);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const mode = authMode();
  if (mode === 'supabase') {
    const supabase = await supabaseServer();
    // getUser() validates the token with Supabase Auth instead of trusting the cookie.
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    const user = { id: data.user.id, email: data.user.email ?? null };
    await ensureProfile(user);
    return user;
  }
  if (mode === 'demo') {
    const store = await cookies();
    const id = verifyDemoSession(store.get(DEMO_COOKIE)?.value);
    if (!id) return null;
    const rows = await db()<{ id: string; email: string | null }[]>`select id, email from auth.users where id = ${id}`;
    if (!rows.length) return null;
    const user = { id: rows[0].id, email: rows[0].email };
    await ensureProfile(user);
    return user;
  }
  return null;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, 'Sign in to continue.');
  return user;
}

/** Demo-mode sign in: finds or creates a local user for this email. Never available with Supabase. */
export async function demoSignIn(email: string): Promise<SessionUser> {
  if (!demoMode()) throw new HttpError(403, 'Demo sign-in is disabled.');
  const normalized = email.trim().toLowerCase();
  const rows = await db()<{ id: string; email: string }[]>`
    insert into auth.users (email) values (${normalized})
    on conflict (email) do update set email = excluded.email
    returning id, email`;
  const user = { id: rows[0].id, email: rows[0].email };
  await ensureProfile(user);
  return user;
}
