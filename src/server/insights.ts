import 'server-only';
import { z } from 'zod';
import { withUser } from './db';
import { titleKey } from './catalog';
import type { TitleSnapshot } from './providers/types';

const CARD = `le.id as "entryId", coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
  t.display_title as title, t.original_title as "originalTitle", t.release_year as year, t.kind, t.poster_path as "posterPath",
  le.status, le.rating, le.favorite, le.created_at as "createdAt", le.rated_at as "ratedAt", le.last_watched_at as "lastWatchedAt"`;

export interface HomeCard {
  entryId: string; key: string; title: string; originalTitle: string | null; year: number | null; kind: 'movie' | 'tv';
  posterPath: string | null; status: string; rating: number | null; favorite: boolean; createdAt: string; ratedAt: string | null; lastWatchedAt: string | null;
}

export async function getHome(userId: string, today: string) {
  return withUser(userId, async (tx) => {
    const base = tx.unsafe(CARD);
    const [counts] = await tx<{ total: number; watching: number; planned: number; completed: number }[]>`
      select count(*)::int as total, count(*) filter (where status = 'watching')::int as watching,
             count(*) filter (where status = 'plan_to_watch')::int as planned, count(*) filter (where status = 'completed')::int as completed
      from library_entries where user_id = ${userId}`;
    if (!counts.total) return { counts, continueTracking: [], recentlyAdded: [], recentlyRated: [], nextPicks: [], upNext: [], recommendations: [] };

    const continueTracking = await tx<(HomeCard & { nextSeason: number | null; nextEpisode: number | null; nextName: string | null; watched: number; aired: number })[]>`
      select ${base}, nx."seasonNumber" as "nextSeason", nx."episodeNumber" as "nextEpisode", nx.name as "nextName",
             (select count(*)::int from episode_progress ep join episodes e on e.id = ep.episode_id
              where ep.entry_id = le.id and ep.cycle = le.current_cycle and e.season_number > 0) as watched,
             (select count(*)::int from episodes e where e.title_id = t.id and e.season_number > 0 and e.air_date <= ${today}) as aired
      from library_entries le join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      left join lateral (
        select e.season_number as "seasonNumber", e.episode_number as "episodeNumber", e.name from episodes e
        where e.title_id = t.id and e.season_number > 0 and e.air_date <= ${today}
          and not exists (select 1 from episode_progress ep where ep.episode_id = e.id and ep.entry_id = le.id and ep.cycle = le.current_cycle)
        order by e.season_number, e.episode_number limit 1
      ) nx on true
      where le.user_id = ${userId} and le.status = 'watching'
      order by le.last_watched_at desc nulls last, le.updated_at desc limit 12`;

    const recentlyAdded = await tx<HomeCard[]>`
      select ${base} from library_entries le join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where le.user_id = ${userId} order by le.created_at desc limit 12`;

    const recentlyRated = await tx<HomeCard[]>`
      select ${base} from library_entries le join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where le.user_id = ${userId} and le.rating is not null order by le.rated_at desc nulls last limit 12`;

    const nextPicks = await tx<HomeCard[]>`
      select ${base} from library_entries le join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where le.user_id = ${userId} and le.status = 'plan_to_watch'
      order by le.favorite desc, exists (select 1 from collection_items ci where ci.entry_id = le.id) desc, le.created_at asc limit 8`;

    const upNext = await tx<{ key: string; title: string; posterPath: string | null; seasonNumber: number; episodeNumber: number; airDate: string | null; name: string | null }[]>`
      select distinct on (t.id) coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
             t.display_title as title, t.poster_path as "posterPath", e.season_number as "seasonNumber",
             e.episode_number as "episodeNumber", e.air_date as "airDate", e.name
      from library_entries le join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      join episodes e on e.title_id = t.id and e.season_number > 0 and e.air_date > ${today}
      where le.user_id = ${userId} and le.status in ('watching', 'plan_to_watch', 'completed', 'on_hold')
      order by t.id, e.air_date, e.season_number, e.episode_number`;
    upNext.sort((a, b) => (a.airDate ?? '').localeCompare(b.airDate ?? ''));

    const recommendations = await recommend(tx, userId, 8);
    return { counts, continueTracking, recentlyAdded, recentlyRated, nextPicks, upNext: upNext.slice(0, 8), recommendations };
  });
}

/**
 * Recommendations without an LLM: provider "recommended"/"similar" relationships of titles you
 * rated highly or favorited, weighted by your rating and how many of your titles point to them.
 * Titles already in your library are excluded.
 */
async function recommend(tx: Parameters<Parameters<typeof withUser>[1]>[0], userId: string, limit: number) {
  const seeds = await tx<{ title: string; rating: number | null; favorite: boolean; extra: { recommendations?: TitleSnapshot[]; similar?: TitleSnapshot[] } }[]>`
    select t.display_title as title, le.rating, le.favorite, t.extra
    from library_entries le join titles t on t.id = le.title_id
    where le.user_id = ${userId} and (le.rating >= 7.5 or le.favorite)
    order by le.rating desc nulls last limit 30`;
  if (!seeds.length) return [];
  const owned = new Set(
    (await tx<{ k: string }[]>`
      select ti.provider || '-' || ti.media_type || '-' || ti.external_id as k
      from library_entries le join title_identities ti on ti.title_id = le.title_id where le.user_id = ${userId}`).map((r) => r.k),
  );
  const scores = new Map<string, { snap: TitleSnapshot; score: number; because: string[] }>();
  for (const s of seeds) {
    const weight = (s.rating ?? 8) - 6 + (s.favorite ? 1.5 : 0);
    const recs = [...(s.extra?.recommendations ?? []).map((r) => ({ r, w: 1 })), ...(s.extra?.similar ?? []).map((r) => ({ r, w: 0.5 }))];
    recs.forEach(({ r, w }, i) => {
      const key = titleKey(r.provider, r.mediaType, r.externalId);
      if (owned.has(key)) return;
      const cur = scores.get(key) ?? { snap: r, score: 0, because: [] };
      cur.score += weight * w * (1 - i / 40);
      if (!cur.because.includes(s.title) && cur.because.length < 2) cur.because.push(s.title);
      scores.set(key, cur);
    });
  }
  return [...scores.entries()]
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, limit)
    .map(([key, v]) => ({ key, ...v.snap, because: v.because }));
}

// ───────────────────────── Pick something for me ─────────────────────────

export const pickSchema = z.object({
  kind: z.enum(['movie', 'tv']).optional(),
  maxMinutes: z.number().int().min(10).max(600).optional(),
  genre: z.string().max(60).optional(),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  language: z.string().regex(/^[a-z]{2,3}$/).optional(),
  collectionId: z.string().uuid().optional(),
  includeRewatches: z.boolean().optional(),
  exclude: z.array(z.string().uuid()).max(50).optional(),
});

export async function pickForMe(userId: string, input: z.infer<typeof pickSchema>) {
  return withUser(userId, async (tx) => {
    const statuses = input.includeRewatches ? ['plan_to_watch', 'on_hold', 'completed'] : ['plan_to_watch', 'on_hold'];
    const candidates = await tx<{
      entryId: string; key: string; title: string; year: number | null; kind: 'movie' | 'tv'; posterPath: string | null; status: string;
      runtime: number | null; episodeRuntime: number | null; createdAt: string; favorite: boolean; rating: number | null;
      genres: string[]; countries: string[]; inCollections: string[];
    }[]>`
      select le.id as "entryId", coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
             t.display_title as title, t.release_year as year, t.kind, t.poster_path as "posterPath", le.status,
             t.runtime_minutes as runtime, t.episode_runtime_minutes as "episodeRuntime", le.created_at as "createdAt",
             le.favorite, le.rating,
             coalesce((select array_agg(g.name) from title_genres tg join genres g on g.id = tg.genre_id where tg.title_id = t.id), '{}') as genres,
             coalesce(le.override_countries, (select array_agg(country_code) from title_countries where title_id = t.id), '{}') as countries,
             coalesce((select array_agg(c.name) from collection_items ci join collections c on c.id = ci.collection_id where ci.entry_id = le.id), '{}') as "inCollections"
      from library_entries le join titles t on t.id = le.title_id
      left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where le.user_id = ${userId} and le.status = any(${statuses}::text[])
        ${input.kind ? tx`and t.kind = ${input.kind}` : tx``}
        ${input.language ? tx`and t.original_language = ${input.language}` : tx``}
        ${input.collectionId ? tx`and exists (select 1 from collection_items ci where ci.entry_id = le.id and ci.collection_id = ${input.collectionId})` : tx``}
        ${input.exclude?.length ? tx`and not (le.id = any(${input.exclude}::uuid[]))` : tx``}`;

    // Genre affinity: your average rating per genre.
    const affinity = new Map(
      (await tx<{ name: string; avg: number; n: number }[]>`
        select g.name, avg(le.rating)::float as avg, count(*)::int as n
        from library_entries le join title_genres tg on tg.title_id = le.title_id join genres g on g.id = tg.genre_id
        where le.user_id = ${userId} and le.rating is not null group by g.name`).map((r) => [r.name, r]),
    );

    const filtered = candidates.filter((c) => {
      if (input.genre && !c.genres.some((g) => g.toLowerCase() === input.genre!.toLowerCase())) return false;
      if (input.country && !c.countries.includes(input.country)) return false;
      if (input.maxMinutes) {
        const minutes = c.kind === 'movie' ? c.runtime : c.episodeRuntime;
        if (minutes === null || minutes > input.maxMinutes) return false;
      }
      return true;
    });
    if (!filtered.length) return { pick: null, reasons: [], considered: 0 };

    const scored = filtered.map((c) => {
      const reasons: string[] = [];
      let score = 1;
      const best = c.genres.map((g) => affinity.get(g)).filter((a): a is { name: string; avg: number; n: number } => Boolean(a && a.n >= 2)).sort((a, b) => b.avg - a.avg)[0];
      if (best) {
        score += Math.max(0, best.avg - 6) * 0.6;
        reasons.push(`You rate ${best.name} titles ${best.avg.toFixed(1)} on average (${best.n} rated).`);
      }
      const ageDays = (Date.now() - new Date(c.createdAt).getTime()) / 86_400_000;
      if (ageDays > 60) {
        score += Math.min(2, ageDays / 180);
        reasons.push(`It has been on your list for ${ageDays > 365 ? `${Math.floor(ageDays / 365)} year${ageDays >= 730 ? 's' : ''}` : `${Math.round(ageDays / 30)} months`}.`);
      }
      if (c.favorite) { score += 1; reasons.push('You marked it as a favorite.'); }
      if (c.inCollections.length) { score += 0.5; reasons.push(`It's in your “${c.inCollections[0]}” collection.`); }
      if (c.status === 'completed') reasons.push(c.rating ? `A rewatch: you gave it ${c.rating}.` : 'A rewatch of something you finished.');
      if (c.status === 'on_hold') reasons.push('You put it on hold earlier; maybe it is time.');
      if (input.maxMinutes) {
        const minutes = c.kind === 'movie' ? c.runtime : c.episodeRuntime;
        reasons.push(c.kind === 'movie' ? `Runs ${minutes} min, within your ${input.maxMinutes}.` : `Episodes run about ${minutes} min.`);
      }
      return { c, score, reasons };
    });
    // Weighted random so the same title doesn't win every time.
    const total = scored.reduce((a, s) => a + s.score, 0);
    let r = Math.random() * total;
    let chosen = scored[0];
    for (const s of scored) {
      r -= s.score;
      if (r <= 0) { chosen = s; break; }
    }
    if (!chosen.reasons.length) chosen.reasons.push('It matches your filters and is waiting in your watchlist.');
    return { pick: chosen.c, reasons: chosen.reasons, considered: filtered.length };
  });
}

// ───────────────────────── Statistics ─────────────────────────

export async function getStats(userId: string, opts: { year?: number; today: string }) {
  return withUser(userId, async (tx) => {
    const y = opts.year;
    const from = y ? `${y}-01-01` : '0001-01-01';
    const to = y ? `${y}-12-31` : '9999-12-31';

    // "Watched" titles: a finished viewing (dated within range when a year is chosen) or, for
    // series, at least one episode watched. Partial series count as "in progress", not complete.
    const [totals] = await tx<{
      entries: number; movies_completed: number; series_completed: number; series_in_progress: number; rated: number; unrated: number;
      sessions: number; rewatches: number; undated_completions: number;
    }[]>`
      select
        (select count(*)::int from library_entries where user_id = ${userId}) as entries,
        (select count(distinct le.id)::int from library_entries le join titles t on t.id = le.title_id
          join watch_sessions ws on ws.entry_id = le.id
          where le.user_id = ${userId} and t.kind = 'movie' and ${y ? tx`ws.finished_on between ${from} and ${to}` : tx`(le.status = 'completed' or ws.finished_on is not null)`}) as movies_completed,
        (select count(distinct le.id)::int from library_entries le join titles t on t.id = le.title_id
          join watch_sessions ws on ws.entry_id = le.id
          where le.user_id = ${userId} and t.kind = 'tv' and ${y ? tx`ws.finished_on between ${from} and ${to}` : tx`le.status = 'completed'`}) as series_completed,
        (select count(distinct le.id)::int from library_entries le join titles t on t.id = le.title_id
          where le.user_id = ${userId} and t.kind = 'tv' and le.status <> 'completed'
            and exists (select 1 from episode_progress ep where ep.entry_id = le.id and ep.watched_at::date between ${from} and ${to})) as series_in_progress,
        (select count(*)::int from library_entries where user_id = ${userId} and rating is not null) as rated,
        (select count(*)::int from library_entries where user_id = ${userId} and rating is null) as unrated,
        (select count(*)::int from watch_sessions where user_id = ${userId} and ${y ? tx`finished_on between ${from} and ${to}` : tx`true`}) as sessions,
        (select count(*)::int from watch_sessions where user_id = ${userId} and is_rewatch and ${y ? tx`finished_on between ${from} and ${to}` : tx`true`}) as rewatches,
        (select count(*)::int from watch_sessions where user_id = ${userId} and finished_on is null) as undated_completions`;

    const ratingDistribution = await tx<{ rating: number; count: number }[]>`
      select rating, count(*)::int as count from library_entries
      where user_id = ${userId} and rating is not null ${y ? tx`and extract(year from rated_at) = ${y}` : tx``}
      group by rating order by rating`;

    // Watched set used for breakdowns (each title counted once, regardless of rewatches).
    const watchedSet = tx`
      select le.id, le.title_id, le.override_countries from library_entries le
      where le.user_id = ${userId} and (
        exists (select 1 from watch_sessions ws where ws.entry_id = le.id and ${y ? tx`ws.finished_on between ${from} and ${to}` : tx`true`})
        or exists (select 1 from episode_progress ep where ep.entry_id = le.id and ep.watched_at::date between ${from} and ${to})
        ${y ? tx`` : tx`or le.status = 'completed'`}
      )`;

    const byCountry = await tx<{ code: string; name: string; count: number }[]>`
      with w as (${watchedSet})
      select u.code, coalesce(c.name, 'Unknown') as name, count(distinct w.id)::int as count from w
      cross join lateral unnest(coalesce(w.override_countries,
        (select coalesce(array_agg(tc.country_code) filter (where tc.role = 'origin'), array_agg(tc.country_code) filter (where tc.role = 'production'))
         from title_countries tc where tc.title_id = w.title_id), array['??'])) as u(code)
      left join countries c on c.code = u.code
      group by u.code, c.name order by count desc limit 15`;
    const byLanguage = await tx<{ code: string | null; name: string | null; count: number }[]>`
      with w as (${watchedSet})
      select t.original_language as code, l.name, count(*)::int as count from w join titles t on t.id = w.title_id
      left join languages l on l.code = t.original_language group by t.original_language, l.name order by count desc limit 15`;
    const byGenre = await tx<{ name: string; count: number }[]>`
      with w as (${watchedSet})
      select g.name, count(distinct w.id)::int as count from w join title_genres tg on tg.title_id = w.title_id
      join genres g on g.id = tg.genre_id group by g.name order by count desc limit 15`;

    const activity = await tx<{ month: string; episodes: number; finished: number }[]>`
      with months as (
        select to_char(d, 'YYYY-MM') as month from generate_series(
          ${y ? tx`${from}::date` : tx`date_trunc('month', ${opts.today}::date) - interval '11 months'`},
          ${y ? tx`${to}::date` : tx`${opts.today}::date`}, interval '1 month') d
      )
      select m.month,
        (select count(*)::int from episode_progress ep where ep.user_id = ${userId} and to_char(ep.watched_at, 'YYYY-MM') = m.month) as episodes,
        (select count(*)::int from watch_sessions ws where ws.user_id = ${userId} and to_char(ws.finished_on, 'YYYY-MM') = m.month) as finished
      from months m order by m.month`;

    // Estimated watch time. Movies: runtime × dated or undated finished viewings (rewatches counted
    // as separate viewings, flagged). Series: episode runtime × episodes watched (each cycle counts).
    const [time] = await tx<{ movie_minutes: number; episode_minutes: number; episodes_without_runtime: number; movies_without_runtime: number; rewatch_minutes: number }[]>`
      select
        coalesce((select sum(t.runtime_minutes)::int from watch_sessions ws join library_entries le on le.id = ws.entry_id join titles t on t.id = le.title_id
                  where ws.user_id = ${userId} and t.kind = 'movie' and ${y ? tx`ws.finished_on between ${from} and ${to}` : tx`true`}), 0) as movie_minutes,
        coalesce((select sum(coalesce(e.runtime_minutes, t.episode_runtime_minutes))::int from episode_progress ep
                  join episodes e on e.id = ep.episode_id join titles t on t.id = e.title_id
                  where ep.user_id = ${userId} and ep.watched_at::date between ${from} and ${to}), 0) as episode_minutes,
        (select count(*)::int from episode_progress ep join episodes e on e.id = ep.episode_id join titles t on t.id = e.title_id
          where ep.user_id = ${userId} and e.runtime_minutes is null and t.episode_runtime_minutes is null and ep.watched_at::date between ${from} and ${to}) as episodes_without_runtime,
        (select count(*)::int from watch_sessions ws join library_entries le on le.id = ws.entry_id join titles t on t.id = le.title_id
          where ws.user_id = ${userId} and t.kind = 'movie' and t.runtime_minutes is null and ${y ? tx`ws.finished_on between ${from} and ${to}` : tx`true`}) as movies_without_runtime,
        coalesce((select sum(t.runtime_minutes)::int from watch_sessions ws join library_entries le on le.id = ws.entry_id join titles t on t.id = le.title_id
                  where ws.user_id = ${userId} and t.kind = 'movie' and ws.is_rewatch and ${y ? tx`ws.finished_on between ${from} and ${to}` : tx`true`}), 0) as rewatch_minutes`;

    // Most-watched cast: top-billed (first 8) cast across distinct watched titles. Shown only when
    // someone appears in at least two of them.
    const topCast = await tx<{ key: string; name: string; profilePath: string | null; titles: number; sample: string[] }[]>`
      with w as (${watchedSet})
      select p.provider || '-' || p.external_id as key, p.name, p.profile_path as "profilePath",
             count(distinct w.title_id)::int as titles,
             (array_agg(distinct t.display_title))[1:3] as sample
      from w join credits c on c.title_id = w.title_id and c.credit_type = 'cast' and c.ordering < 8
      join people p on p.id = c.person_id join titles t on t.id = w.title_id
      group by p.id having count(distinct w.title_id) >= 2
      order by titles desc, p.name limit 10`;

    const years = await tx<{ year: number }[]>`
      select distinct y::int as year from (
        select extract(year from finished_on) as y from watch_sessions where user_id = ${userId} and finished_on is not null
        union select extract(year from watched_at) from episode_progress where user_id = ${userId}
      ) s where y is not null order by year desc`;

    let highlights = null;
    if (y) {
      highlights = await tx<{ key: string; title: string; posterPath: string | null; rating: number | null; finishedOn: string | null }[]>`
        select distinct on (le.id) coalesce(ti.provider || '-' || ti.media_type || '-' || ti.external_id, t.id::text) as key,
               t.display_title as title, t.poster_path as "posterPath", coalesce(ws.rating, le.rating) as rating, ws.finished_on as "finishedOn"
        from watch_sessions ws join library_entries le on le.id = ws.entry_id join titles t on t.id = le.title_id
        left join title_identities ti on ti.title_id = t.id and ti.is_primary
        where ws.user_id = ${userId} and ws.finished_on between ${from} and ${to} and coalesce(ws.rating, le.rating) is not null
        order by le.id, coalesce(ws.rating, le.rating) desc`;
      highlights.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      highlights = highlights.slice(0, 10);
    }

    return {
      year: y ?? null,
      totals,
      ratingDistribution,
      byCountry,
      byLanguage,
      byGenre,
      activity,
      time,
      topCast,
      years: years.map((r) => r.year),
      highlights,
    };
  });
}
