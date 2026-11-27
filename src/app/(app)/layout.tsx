import { redirect } from 'next/navigation';
import { authMode, getSessionUser } from '@/server/auth';
import { tmdbConfigured } from '@/server/providers';
import { Providers } from '@/components/providers';
import { AppShell } from '@/components/shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return (
    <Providers session={{ user: { id: user.id, email: user.email }, mode: { auth: authMode(), metadata: tmdbConfigured() ? 'tmdb' : 'demo' } }}>
      <AppShell>{children}</AppShell>
    </Providers>
  );
}
