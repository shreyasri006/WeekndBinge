/**
 * Fills a demo account with sample library data through the app's own API.
 * Run while `npm run dev` is up (demo mode):  npm run db:seed-demo
 * Everything it creates is sample data on demo titles.
 */
const BASE = process.env.SEED_BASE_URL ?? 'http://localhost:3000';
const EMAIL = process.env.SEED_EMAIL ?? 'demo@weekndbinge.local';
let cookie = '';

async function call(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}

const PLAN: { key: string; status?: string; rating?: number; favorite?: boolean; notes?: string; review?: string; tags?: string[]; episodes?: number; finished?: string }[] = [
  { key: 'demo-tv-kr-cloy', status: 'watching', rating: 8.5, notes: 'Watched with my sister. The piano scene!', tags: ['comfort', 'kdrama'], episodes: 6 },
  { key: 'demo-tv-kr-reply1988', status: 'completed', rating: 9.5, favorite: true, review: 'The best ensemble family drama I know.', tags: ['comfort', 'kdrama'], finished: '2025-08-14' },
  { key: 'demo-movie-kr-parasite', status: 'completed', rating: 9, review: 'Funny until it absolutely is not.', finished: '2024-02-02' },
  { key: 'demo-movie-in-rrr', status: 'completed', rating: 8, notes: 'Saw it in a packed theater. Naatu Naatu got a standing ovation.', tags: ['big-screen'], finished: '2022-04-03' },
  { key: 'demo-movie-in-3idiots', status: 'completed', rating: 8.5, finished: undefined },
  { key: 'demo-tv-in-familyman', status: 'plan_to_watch' },
  { key: 'demo-tv-us-breakingbad', status: 'completed', rating: 9.5, favorite: true, tags: ['rewatch'] },
  { key: 'demo-tv-us-thebear', status: 'watching', rating: 8, episodes: 12 },
  { key: 'demo-tv-jp-frieren', status: 'watching', rating: 9, episodes: 10, tags: ['anime'] },
  { key: 'demo-movie-jp-spiritedaway', status: 'completed', rating: 10, favorite: true, finished: '2023-12-25' },
  { key: 'demo-tv-de-dark', status: 'on_hold', episodes: 4 },
  { key: 'demo-movie-th-badgenius', status: 'plan_to_watch' },
  { key: 'demo-movie-za-octopus', status: 'plan_to_watch' },
];

async function main() {
  await call('/api/auth/demo', 'POST', { email: EMAIL });
  const { id: weekend } = await call('/api/collections', 'POST', { name: 'Weekend movies' });
  const { id: comfort } = await call('/api/collections', 'POST', { name: 'Comfort shows' });
  for (const p of PLAN) {
    const { entry } = await call('/api/library', 'POST', { titleKey: p.key, status: p.status === 'completed' ? undefined : p.status });
    if (p.status === 'completed') await call(`/api/library/${entry.id}`, 'PATCH', { status: 'completed', ...(p.finished ? { completedOn: p.finished } : {}) });
    if (p.rating) await call(`/api/library/${entry.id}`, 'PATCH', { rating: p.rating });
    if (p.favorite) await call(`/api/library/${entry.id}`, 'PATCH', { favorite: true });
    if (p.notes) await call(`/api/library/${entry.id}/text`, 'PUT', { field: 'notes', body: p.notes, baseVersion: 0 });
    if (p.review) await call(`/api/library/${entry.id}/text`, 'PUT', { field: 'review', body: p.review, baseVersion: 0 });
    if (p.tags) await call(`/api/library/${entry.id}/tags`, 'PUT', { names: p.tags });
    if (p.key.includes('-movie-') && p.status === 'plan_to_watch') await call(`/api/library/${entry.id}/collections`, 'PUT', { ids: [weekend] });
    if (p.tags?.includes('comfort')) await call(`/api/library/${entry.id}/collections`, 'PUT', { ids: [comfort] });
    if (p.episodes) {
      const s1 = await call(`/api/titles/${p.key}/seasons/1`);
      const ids = s1.episodes.filter((e: { aired: boolean }) => e.aired).slice(0, p.episodes).map((e: { id: string }) => e.id);
      if (ids.length) await call(`/api/library/${entry.id}/progress`, 'POST', { episodeIds: ids, watched: true });
    }
    console.log(`saved ${p.key}`);
  }
  console.log(`\nDone. Sign in as ${EMAIL} (demo mode) to explore.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
