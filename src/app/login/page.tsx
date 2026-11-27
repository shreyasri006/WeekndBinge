import { redirect } from 'next/navigation';
import { authMode, getSessionUser } from '@/server/auth';
import { tmdbConfigured } from '@/server/providers';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const user = await getSessionUser().catch(() => null);
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith('/') && !sp.next.startsWith('//') ? sp.next : '/';
  if (user) redirect(next);
  return <LoginForm mode={authMode()} metadata={tmdbConfigured() ? 'tmdb' : 'demo'} next={next} linkError={sp.error === 'link'} />;
}
