import Link from 'next/link';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { APP_NAME, TMDB_ATTRIBUTION } from '@/lib/config';
import { Wordmark } from '@/components/shell';
import { authMode } from '@/server/auth';
import { tmdbConfigured } from '@/server/providers';

export const metadata = { title: 'About & credits' };
export const dynamic = 'force-dynamic';

export default function AboutPage() {
  const auth = authMode();
  const live = tmdbConfigured();
  // The official TMDB logo must be downloaded from TMDB (see README) and placed in /public.
  const hasLogo = existsSync(join(process.cwd(), 'public', 'tmdb-logo.svg'));
  return (
    <main className="mx-auto max-w-[680px] px-4 py-10">
      <Link href="/" aria-label={`${APP_NAME} home`}>
        <Wordmark />
      </Link>
      <h1 className="mt-8 font-display text-[34px] font-medium tracking-[-0.015em]">About {APP_NAME}</h1>
      <p className="mt-3 text-[16px] leading-relaxed text-muted">
        A private journal for the films and series you watch. Your library, ratings, notes, and diary belong to your account, and you can export all of it at any time.
      </p>

      <section className="mt-8 rounded-[14px] border border-line bg-surface p-5" aria-labelledby="credits-h">
        <h2 id="credits-h" className="font-display text-[22px] font-medium">Data sources & credits</h2>
        <div className="mt-4 flex items-start gap-4">
          {/* TMDB's approved logo, unaltered, smaller than the app's own mark. */}
          <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer" className="shrink-0" aria-label="The Movie Database (TMDB)">
            {hasLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src="/tmdb-logo.svg" alt="TMDB" width={86} height={37} />
            ) : (
              <span className="inline-flex h-9 items-center rounded-md border border-line px-3 text-[13px] font-bold">TMDB</span>
            )}
          </a>
          <p className="text-[14px] leading-relaxed">
            {TMDB_ATTRIBUTION} Movie, series, people, and artwork metadata comes from{' '}
            <a className="font-semibold text-accent hover:underline" href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">
              The Movie Database (TMDB)
            </a>
            .
          </p>
        </div>
        <p className="mt-4 text-[14px] leading-relaxed text-muted">
          Streaming availability is provided by <strong className="text-ink">JustWatch</strong> via TMDB. It varies by region and changes often; {APP_NAME} doesn&apos;t host or stream any content.
        </p>
        <p className="mt-3 text-[14px] leading-relaxed text-muted">Audience scores shown on title pages are labeled with their source. Your own ratings are always shown separately.</p>
      </section>

      <section id="demo" className="mt-6 rounded-[14px] border border-dashed border-hold/60 p-5" aria-labelledby="mode-h">
        <h2 id="mode-h" className="font-display text-[22px] font-medium">This server&apos;s setup</h2>
        <ul className="mt-3 space-y-2 text-[14px]">
          <li>
            <strong>Catalog:</strong> {live ? 'Live TMDB data.' : 'Demo sample data. A small built-in set of real titles with hand-entered details and generated episode lists, no artwork. Add TMDB_READ_ACCESS_TOKEN to use the live catalog.'}
          </li>
          <li>
            <strong>Sign-in:</strong>{' '}
            {auth === 'supabase' ? 'Supabase accounts.' : auth === 'demo' ? 'Demo sign-in with no password, for local testing only. Configure Supabase for real accounts.' : 'Not configured.'}
          </li>
        </ul>
      </section>

      <section className="mt-6 text-[14px] leading-relaxed text-muted">
        <h2 className="font-display text-[22px] font-medium text-ink">Privacy</h2>
        <p className="mt-2">
          Everything you save is private. There is no public profile or feed. Private notes are never sent to an AI service. Recommendations use your ratings, genres, and TMDB&apos;s
          related titles, computed on this server.
        </p>
      </section>
    </main>
  );
}
