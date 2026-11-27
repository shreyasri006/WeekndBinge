import 'server-only';
import { createDemoProvider } from './demo';
import { createTmdbProvider } from './tmdb';
import type { MediaProvider, ProviderId } from './types';

let tmdb: MediaProvider | null = null;
let demo: MediaProvider | null = null;

export function tmdbConfigured(): boolean {
  return Boolean(process.env.TMDB_READ_ACCESS_TOKEN || process.env.TMDB_API_KEY);
}

/** The provider used for new searches: TMDB when configured, otherwise clearly-labeled demo data. */
export function primaryProvider(): MediaProvider {
  return tmdbConfigured() ? getProvider('tmdb') : getProvider('demo');
}

export function getProvider(id: ProviderId): MediaProvider {
  if (id === 'tmdb') {
    tmdb ??= createTmdbProvider({
      token: process.env.TMDB_READ_ACCESS_TOKEN,
      apiKey: process.env.TMDB_API_KEY,
      language: process.env.TMDB_LANGUAGE || 'en-US',
    });
    return tmdb;
  }
  demo ??= createDemoProvider();
  return demo;
}

export function isProviderId(v: string): v is ProviderId {
  return v === 'tmdb' || v === 'demo';
}
