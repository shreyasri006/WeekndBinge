'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createBrowserClient } from '@supabase/ssr';
import { Mail, KeyRound, Loader2 } from 'lucide-react';
import { Wordmark } from '@/components/shell';
import { APP_TAGLINE } from '@/lib/config';

type Mode = 'supabase' | 'demo' | 'unconfigured';

export function LoginForm({ mode, metadata, next, linkError }: { mode: Mode; metadata: 'tmdb' | 'demo'; next: string; linkError: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [signUp, setSignUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(linkError ? 'That sign-in link expired or was already used. Request a new one.' : null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (mode === 'demo') {
        const res = await fetch('/api/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not sign in.');
        window.location.href = next;
        return;
      }
      const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      if (usePassword) {
        const { error } = signUp
          ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
          : await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (signUp) {
          setSent(true);
          return;
        }
        window.location.href = next;
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        setSent(true);
      }
    } catch (err) {
      setMessage((err as Error).message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 text-center">
          <Wordmark className="justify-center" />
          <p className="mt-3 font-display text-[19px] italic text-muted">{APP_TAGLINE}</p>
        </div>

        <div className="card overflow-hidden">
          <div className="p-6">
            {mode === 'unconfigured' ? (
              <div>
                <h1 className="font-display text-[22px] font-medium">Sign-in isn't set up yet</h1>
                <p className="mt-2 text-[15px] text-muted">
                  This deployment has no Supabase project configured. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to the environment, then redeploy. The README walks through it.
                </p>
              </div>
            ) : sent ? (
              <div role="status">
                <h1 className="font-display text-[22px] font-medium">Check your inbox</h1>
                <p className="mt-2 text-[15px] text-muted">
                  We sent a {signUp ? 'confirmation' : 'sign-in'} link to <strong className="text-ink">{email}</strong>. Open it on this device to continue.
                </p>
                <button className="btn-ghost mt-4 -ml-4" onClick={() => setSent(false)}>
                  Use a different email
                </button>
              </div>
            ) : (
              <form onSubmit={submit} noValidate>
                <h1 className="font-display text-[22px] font-medium">{signUp ? 'Create your account' : 'Sign in'}</h1>
                {mode === 'demo' && (
                  <p id="demo-note" className="mt-2 rounded-stub border border-dashed border-hold/60 bg-hold/5 px-3 py-2 text-[13px] text-ink">
                    <strong>Demo sign-in.</strong> No password and no email is sent. Anyone with this address can open its library on this server.
                    Connect Supabase for real accounts.
                  </p>
                )}
                <label className="label mt-5" htmlFor="email">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field"
                  placeholder="you@example.com"
                  aria-describedby={mode === 'demo' ? 'demo-note' : undefined}
                />
                {mode === 'supabase' && usePassword && (
                  <>
                    <label className="label mt-4" htmlFor="password">
                      Password
                    </label>
                    <input
                      id="password"
                      type="password"
                      autoComplete={signUp ? 'new-password' : 'current-password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="field"
                    />
                  </>
                )}
                {message && (
                  <p role="alert" className="mt-3 text-[14px] text-danger">
                    {message}
                  </p>
                )}
                <button type="submit" className="btn-primary mt-5 w-full" disabled={busy || !email.includes('@') || (usePassword && password.length < 8)}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : mode === 'demo' ? null : usePassword ? <KeyRound className="h-4 w-4" aria-hidden /> : <Mail className="h-4 w-4" aria-hidden />}
                  {mode === 'demo' ? 'Continue' : usePassword ? (signUp ? 'Create account' : 'Sign in') : 'Email me a sign-in link'}
                </button>
                {mode === 'supabase' && (
                  <div className="mt-4 flex flex-wrap justify-between gap-2 text-[13px]">
                    <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setUsePassword((v) => !v)}>
                      {usePassword ? 'Use an email link instead' : 'Use a password instead'}
                    </button>
                    {usePassword && (
                      <button type="button" className="font-semibold text-muted hover:text-ink" onClick={() => setSignUp((v) => !v)}>
                        {signUp ? 'I have an account' : 'Create an account'}
                      </button>
                    )}
                  </div>
                )}
              </form>
            )}
          </div>
          <div className="perf mx-0" />
          <div className="px-6 py-4 text-[13px] text-muted">
            Your library is private to your account.
            {metadata === 'demo' && ' This server is using sample titles, not live TMDB data.'}{' '}
            <Link href="/about" className="font-semibold text-ink underline-offset-2 hover:underline">
              About &amp; credits
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
