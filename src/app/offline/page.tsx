import Link from 'next/link';
import { Wordmark } from '@/components/shell';

export const metadata = { title: 'Offline' };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <Wordmark />
      <h1 className="mt-8 font-display text-[26px] font-medium">You&apos;re offline</h1>
      <p className="mt-2 text-[15px] text-muted">
        This page hasn&apos;t been saved on this device yet. Pages you&apos;ve opened before, like your library, still work offline, and changes you make sync when you&apos;re back.
      </p>
      <Link href="/library" className="btn-primary mt-6">
        Open my library
      </Link>
    </main>
  );
}
