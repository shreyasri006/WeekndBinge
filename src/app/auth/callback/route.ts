import { NextResponse } from 'next/server';
import { supabaseServer, supabaseConfigured } from '@/server/auth';

/** Supabase redirects here after a magic link or OAuth sign-in. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = url.searchParams.get('next');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  if (!supabaseConfigured()) return NextResponse.redirect(new URL('/login', url.origin));
  const supabase = await supabaseServer();
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  let error: unknown = null;
  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (tokenHash && type) {
    ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as 'email' | 'magiclink' }));
  } else {
    error = new Error('missing code');
  }
  if (error) return NextResponse.redirect(new URL('/login?error=link', url.origin));
  return NextResponse.redirect(new URL(safeNext, url.origin));
}
