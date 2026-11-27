import 'server-only';
import { classifyAnime, countryName, languageName } from '@/lib/classification';
import { withService, db, type Tx } from './db';
import { getProvider, isProviderId } from './providers';
import { ProviderError, type MediaType, type ProviderId, type ProviderPerson, type ProviderTitle } from './providers/types';
import { log } from './log';

// ───────────────────────── Title keys ─────────────────────────
// Public URLs use readable keys: `tmdb-tv-1396`, `demo-movie-kr-parasite`, or an internal uuid.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TitleKey =
  | { kind: 'id'; id: string }
  | { kind: 'provider'; provider: ProviderId; mediaType: MediaType; externalId: string };

export function parseTitleKey(key: string): TitleKey | null {
  const decoded = decodeURIComponent(key);
  if (UUID_RE.test(decoded)) return { kind: 'id', id: decoded.toLowerCase() };
  const m = decoded.match(/^(tmdb|demo)-(movie|tv)-([A-Za-z0-9-]{1,80})$/);
  if (!m || !isProviderId(m[1])) return null;
  return { kind: 'provider', provider: m[1], mediaType: m[2] as MediaType, externalId: m[3] };
}

export function titleKey(provider: string, mediaType: string, externalId: string): string {
  return `${provider}-${mediaType}-${externalId}`;
}

export function parsePersonKey(key: string): { provider: ProviderId; externalId: string } | null {
  const m = decodeURIComponent(key).match(/^(tmdb|demo)-([A-Za-z0-9-]{1,80})$/);
  if (!m || !isProviderId(m[1])) return null;
  return { provider: m[1], externalId: m[2] };
}

// ───────────────────────── Freshness policy ─────────────────────────

const DAY = 24 * 60 * 60 * 1000;
export const TITLE_MAX_AGE_MS = 7 * DAY;
const SEASON_MAX_AGE_ONGOING_MS = 2 * DAY;
const SEASON_MAX_AGE_ENDED_MS = 30 * DAY;
const PERSON_MAX_AGE_MS = 14 * DAY;

function isStale(fetchedAt: string | null, maxAge: number) {
  return !fetchedAt || Date.now() - new Date(fetchedAt).getTime() > maxAge;
}

// ───────────────────────── Dimensions ─────────────────────────

const COUNTRY_RE = /^[A-Z]{2}$/;
const LANGUAGE_RE = /^[a-z]{2,3}$/;

async function ensureDimensions(
  tx: Tx,
  countries: string[],
  languages: string[],
  genres: { id: string; name: string }[],
  provider: string,
) {
  const c = [...new Set(countries.filter((x) => COUNTRY_RE.test(x)))];
  const l = [...new Set(languages.filter((x) => LANGUAGE_RE.test(x)))];
  if (c.length) {
    await tx`insert into countries ${tx(c.map((code) => ({ code, name: countryName(code) })), 'code', 'name')}
             on conflict (code) do nothing`;
  }
  if (l.length) {
    await tx`insert into languages ${tx(l.map((code) => ({ code, name: languageName(code) })), 'code', 'name')}
             on conflict (code) do nothing`;
  }
  if (genres.length) {
    const uniq = [...new Map(genres.map((g) => [g.id, g])).values()];
    await tx`insert into genres ${tx(uniq.map((g) => ({ id: g.id, name: g.name, provider })), 'id', 'name', 'provider')}
             on conflict (id) do update set name = excluded.name`;
  }
  return { countries: c, languages: l };
}

// ───────────────────────── Title ingestion ─────────────────────────

/**
 * Normalize and store provider metadata. Touches catalog tables only — library entries, notes,
 * sessions, and progress are never written here, so a refresh cannot overwrite personal data.
 * Episodes and seasons are upserted, never deleted, so existing progress always has its target.
 */
export async function upsertProviderTitle(pt: ProviderTitle): Promise<string> {
  return withService(async (tx) => {
    const effectiveOrigin = pt.originCountries.length ? pt.originCountries : pt.productionCountries;
    const cls = classifyAnime({
      genreIds: pt.genres.map((g) => g.id),
      originalLanguage: pt.originalLanguage,
      originCountries: effectiveOrigin,
      keywordIds: pt.keywordIds,
    });
    const dims = await ensureDimensions(
      tx,
      [...pt.originCountries, ...pt.productionCountries],
      [pt.originalLanguage ?? '', ...pt.spokenLanguages].filter(Boolean),
      pt.genres,
      pt.provider,
    );
    const originalLanguage = pt.originalLanguage && dims.languages.includes(pt.originalLanguage) ? pt.originalLanguage : null;
    const extra = {
      videos: pt.videos,
      recommendations: pt.recommendations,
      similar: pt.similar,
      episodeGroupCount: pt.episodeGroupCount,
      keywordIds: pt.keywordIds,
    };
    const row = {
      kind: pt.mediaType,
      source: pt.provider,
      display_title: pt.title,
      original_title: pt.originalTitle,
      original_language: originalLanguage,
      overview: pt.overview,
      tagline: pt.tagline,
      release_date: pt.releaseDate,
      last_air_date: pt.lastAirDate,
      runtime_minutes: pt.runtime,
      episode_runtime_minutes: pt.episodeRuntime,
      production_status: pt.status,
      format: pt.format,
      number_of_seasons: pt.numberOfSeasons,
      number_of_episodes: pt.numberOfEpisodes,
      poster_path: pt.posterPath,
      backdrop_path: pt.backdropPath,
      external_rating: pt.voteAverage,
      external_rating_count: pt.voteCount,
      external_rating_source: pt.provider === 'tmdb' ? 'TMDB users' : 'Demo sample score',
      is_animation: cls.isAnimation,
      is_anime: cls.isAnime,
      anime_basis: cls.basis,
      homepage: pt.homepage,
      extra: tx.json(extra as never),
      details_fetched_at: new Date().toISOString(),
      refresh_failed_at: null,
      refresh_error: null,
    };

    const existing = await tx<{ title_id: string }[]>`
      select title_id from title_identities
      where provider = ${pt.provider} and media_type = ${pt.mediaType} and external_id = ${pt.externalId}`;
    let titleId: string;
    if (existing.length) {
      titleId = existing[0].title_id;
      await tx`update titles set ${tx(row)} where id = ${titleId}`;
    } else {
      const [inserted] = await tx<{ id: string }[]>`insert into titles ${tx(row)} returning id`;
      titleId = inserted.id;
      await tx`insert into title_identities (provider, media_type, external_id, title_id, is_primary)
               values (${pt.provider}, ${pt.mediaType}, ${pt.externalId}, ${titleId}, true)
               on conflict (provider, media_type, external_id) do nothing`;
    }

    // Authoritative external ids help future cross-provider matching. A conflict means another
    // title already claims that id; we never merge on it automatically.
    const extIds: [string, string, string | null | undefined][] = [
      ['imdb', 'title', pt.externalIds.imdb],
      ['tvdb', pt.mediaType, pt.externalIds.tvdb],
      ['wikidata', 'title', pt.externalIds.wikidata],
    ];
    for (const [provider, mediaType, id] of extIds) {
      if (!id) continue;
      await tx`insert into title_identities (provider, media_type, external_id, title_id)
               values (${provider}, ${mediaType}, ${id}, ${titleId})
               on conflict (provider, media_type, external_id) do nothing`;
    }

    await tx`delete from title_countries where title_id = ${titleId}`;
    const countryRows = [
      ...pt.originCountries.filter((c) => dims.countries.includes(c)).map((c) => ({ title_id: titleId, country_code: c, role: 'origin' })),
      ...pt.productionCountries.filter((c) => dims.countries.includes(c)).map((c) => ({ title_id: titleId, country_code: c, role: 'production' })),
    ];
    const uniqCountry = [...new Map(countryRows.map((r) => [`${r.country_code}:${r.role}`, r])).values()];
    if (uniqCountry.length) await tx`insert into title_countries ${tx(uniqCountry, 'title_id', 'country_code', 'role')}`;

    await tx`delete from title_languages where title_id = ${titleId}`;
    const langRows = [
      ...(originalLanguage ? [{ title_id: titleId, language_code: originalLanguage, role: 'original' }] : []),
      ...pt.spokenLanguages.filter((l) => dims.languages.includes(l)).map((l) => ({ title_id: titleId, language_code: l, role: 'spoken' })),
    ];
    const uniqLang = [...new Map(langRows.map((r) => [`${r.language_code}:${r.role}`, r])).values()];
    if (uniqLang.length) await tx`insert into title_languages ${tx(uniqLang, 'title_id', 'language_code', 'role')}`;

    await tx`delete from title_genres where title_id = ${titleId}`;
    const genreRows = [...new Set(pt.genres.map((g) => g.id))].map((id) => ({ title_id: titleId, genre_id: id }));
    if (genreRows.length) await tx`insert into title_genres ${tx(genreRows, 'title_id', 'genre_id')}`;

    await tx`delete from title_alt_titles where title_id = ${titleId}`;
    const altRows = [...new Map(pt.altTitles.map((a) => [a.title, a])).values()]
      .filter((a) => a.title !== pt.title)
      .map((a) => ({ title_id: titleId, title: a.title.slice(0, 300), country_code: a.country, kind: a.type }));
    if (altRows.length) await tx`insert into title_alt_titles ${tx(altRows, 'title_id', 'title', 'country_code', 'kind')}`;

    // People and credits.
    const allCredits = [
      ...pt.cast.map((c) => ({ ...c, type: 'cast' as const })),
      ...pt.crew.map((c) => ({ ...c, type: 'crew' as const })),
    ];
    const peopleRows = [...new Map(allCredits.map((c) => [c.personExternalId, c])).values()].map((c) => ({
      provider: pt.provider,
      external_id: c.personExternalId,
      name: c.name,
      original_name: c.originalName,
      profile_path: c.profilePath,
    }));
    const personIds = new Map<string, string>();
    if (peopleRows.length) {
      const people = await tx<{ id: string; external_id: string }[]>`
        insert into people ${tx(peopleRows, 'provider', 'external_id', 'name', 'original_name', 'profile_path')}
        on conflict (provider, external_id) do update
          set name = excluded.name,
              original_name = coalesce(excluded.original_name, people.original_name),
              profile_path = coalesce(excluded.profile_path, people.profile_path)
        returning id, external_id`;
      for (const p of people) personIds.set(p.external_id, p.id);
    }
    await tx`delete from credits where title_id = ${titleId}`;
    const creditRows = allCredits
      .map((c) => ({
        title_id: titleId,
        person_id: personIds.get(c.personExternalId)!,
        credit_type: c.type,
        character: c.character,
        job: c.job,
        department: c.department,
        is_voice: c.isVoice,
        episode_count: c.episodeCount,
        ordering: c.order,
        credit_key: `${c.type}:${(c.type === 'cast' ? c.character : c.job) ?? ''}`.slice(0, 300),
      }))
      .filter((c) => c.person_id);
    const uniqCredits = [...new Map(creditRows.map((c) => [`${c.person_id}|${c.credit_key}`, c])).values()];
    if (uniqCredits.length) {
      await tx`insert into credits ${tx(uniqCredits, 'title_id', 'person_id', 'credit_type', 'character', 'job', 'department', 'is_voice', 'episode_count', 'ordering', 'credit_key')}`;
    }

    if (pt.mediaType === 'tv' && pt.seasons.length) {
      const seasonRows = pt.seasons.map((s) => ({
        title_id: titleId,
        season_number: s.number,
        name: s.name,
        overview: s.overview,
        air_date: s.airDate,
        episode_count: s.episodeCount,
        poster_path: s.posterPath,
      }));
      await tx`insert into seasons ${tx(seasonRows, 'title_id', 'season_number', 'name', 'overview', 'air_date', 'episode_count', 'poster_path')}
               on conflict (title_id, season_number) do update set
                 name = excluded.name, overview = excluded.overview, air_date = excluded.air_date,
                 episode_count = excluded.episode_count, poster_path = excluded.poster_path`;
    }
    return titleId;
  });
}

export interface EnsureResult {
  titleId: string;
  stale: boolean;
  refreshError: string | null;
}

/**
 * Return a catalog title id for a provider identity, fetching or refreshing details when needed.
 * If the provider fails but we already have a copy, the cached copy is returned with `stale: true`
 * so personal data stays visible during provider outages.
 */
export async function ensureProviderTitle(
  provider: ProviderId,
  mediaType: MediaType,
  externalId: string,
  opts: { force?: boolean } = {},
): Promise<EnsureResult> {
  const rows = await db()<{ title_id: string; details_fetched_at: string | null }[]>`
    select ti.title_id, t.details_fetched_at
    from title_identities ti join titles t on t.id = ti.title_id
    where ti.provider = ${provider} and ti.media_type = ${mediaType} and ti.external_id = ${externalId}`;
  const existing = rows[0];
  if (existing && !opts.force && !isStale(existing.details_fetched_at, TITLE_MAX_AGE_MS)) {
    return { titleId: existing.title_id, stale: false, refreshError: null };
  }
  try {
    const pt = await getProvider(provider).getTitle(mediaType, externalId);
    const titleId = await upsertProviderTitle(pt);
    return { titleId, stale: false, refreshError: null };
  } catch (err) {
    if (!existing) throw err;
    const message = err instanceof ProviderError ? err.userMessage() : 'Refresh failed';
    await db()`update titles set refresh_failed_at = now(), refresh_error = ${message} where id = ${existing.title_id}`;
    log.warn('title refresh failed; serving cached copy', { provider, mediaType, externalId, err });
    return { titleId: existing.title_id, stale: true, refreshError: message };
  }
}

export async function resolveTitleKey(key: string, opts: { force?: boolean } = {}): Promise<EnsureResult | null> {
  const parsed = parseTitleKey(key);
  if (!parsed) return null;
  if (parsed.kind === 'id') {
    const rows = await db()<{ id: string; source: string; kind: MediaType; provider: string | null; external_id: string | null }[]>`
      select t.id, t.source, t.kind, ti.provider, ti.external_id
      from titles t left join title_identities ti on ti.title_id = t.id and ti.is_primary
      where t.id = ${parsed.id}`;
    const row = rows[0];
    if (!row) return null;
    if (row.source !== 'manual' && row.provider && isProviderId(row.provider) && row.external_id) {
      return ensureProviderTitle(row.provider, row.kind, row.external_id, opts);
    }
    return { titleId: row.id, stale: false, refreshError: null };
  }
  return ensureProviderTitle(parsed.provider, parsed.mediaType, parsed.externalId, opts);
}

// ───────────────────────── Seasons & episodes ─────────────────────────

async function titleProviderRef(titleId: string) {
  const rows = await db()<{ provider: string; external_id: string; production_status: string | null; kind: string }[]>`
    select ti.provider, ti.external_id, t.production_status, t.kind
    from titles t join title_identities ti on ti.title_id = t.id and ti.is_primary
    where t.id = ${titleId}`;
  return rows[0] ?? null;
}

export async function ensureSeason(titleId: string, seasonNumber: number): Promise<{ stale: boolean; error: string | null }> {
  const ref = await titleProviderRef(titleId);
  if (!ref || ref.kind !== 'tv' || !isProviderId(ref.provider)) return { stale: false, error: null };
  const seasons = await db()<{ id: string; episodes_fetched_at: string | null }[]>`
    select id, episodes_fetched_at from seasons where title_id = ${titleId} and season_number = ${seasonNumber}`;
  const season = seasons[0];
  const ended = ref.production_status === 'Ended' || ref.production_status === 'Canceled';
  const maxAge = ended ? SEASON_MAX_AGE_ENDED_MS : SEASON_MAX_AGE_ONGOING_MS;
  if (season && !isStale(season.episodes_fetched_at, maxAge)) return { stale: false, error: null };
  try {
    const ps = await getProvider(ref.provider).getSeason(ref.external_id, seasonNumber);
    await withService(async (tx) => {
      const [s] = await tx<{ id: string }[]>`
        insert into seasons (title_id, season_number, name, overview, air_date, episode_count, poster_path, episodes_fetched_at)
        values (${titleId}, ${seasonNumber}, ${ps.name}, ${ps.overview}, ${ps.airDate}, ${ps.episodes.length}, ${ps.posterPath}, now())
        on conflict (title_id, season_number) do update set
          name = excluded.name, overview = coalesce(excluded.overview, seasons.overview), air_date = excluded.air_date,
          episode_count = excluded.episode_count, poster_path = coalesce(excluded.poster_path, seasons.poster_path),
          episodes_fetched_at = now()
        returning id`;
      if (ps.episodes.length) {
        const rows = ps.episodes.map((e) => ({
          title_id: titleId,
          season_id: s.id,
          season_number: seasonNumber,
          episode_number: e.number,
          name: e.name,
          overview: e.overview,
          air_date: e.airDate,
          runtime_minutes: e.runtime,
          still_path: e.stillPath,
          provider_episode_id: e.externalId,
        }));
        await tx`insert into episodes ${tx(rows, 'title_id', 'season_id', 'season_number', 'episode_number', 'name', 'overview', 'air_date', 'runtime_minutes', 'still_path', 'provider_episode_id')}
                 on conflict (title_id, season_number, episode_number) do update set
                   season_id = excluded.season_id, name = excluded.name, overview = excluded.overview,
                   air_date = excluded.air_date, runtime_minutes = excluded.runtime_minutes,
                   still_path = excluded.still_path, provider_episode_id = excluded.provider_episode_id`;
      }
    });
    return { stale: false, error: null };
  } catch (err) {
    if (!season) throw err;
    log.warn('season refresh failed; serving cached copy', { titleId, seasonNumber, err });
    return { stale: true, error: err instanceof ProviderError ? err.userMessage() : 'Refresh failed' };
  }
}

/** Fetch every season's episodes with bounded concurrency. Failures are reported, not thrown. */
export async function ensureAllSeasons(titleId: string, concurrency = 3): Promise<{ failed: number[] }> {
  const seasons = await db()<{ season_number: number }[]>`
    select season_number from seasons where title_id = ${titleId} order by season_number`;
  const queue = seasons.map((s) => s.season_number).slice(0, 60);
  const failed: number[] = [];
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length) {
        const n = queue.shift()!;
        try {
          const r = await ensureSeason(titleId, n);
          if (r.error) failed.push(n);
        } catch {
          failed.push(n);
        }
      }
    }),
  );
  return { failed };
}

// ───────────────────────── People ─────────────────────────

export async function ensurePerson(provider: ProviderId, externalId: string): Promise<{ personId: string; stale: boolean; error: string | null }> {
  const rows = await db()<{ id: string; details_fetched_at: string | null }[]>`
    select id, details_fetched_at from people where provider = ${provider} and external_id = ${externalId}`;
  const existing = rows[0];
  if (existing && !isStale(existing.details_fetched_at, PERSON_MAX_AGE_MS)) {
    return { personId: existing.id, stale: false, error: null };
  }
  let pp: ProviderPerson;
  try {
    pp = await getProvider(provider).getPerson(externalId);
  } catch (err) {
    if (!existing) throw err;
    return { personId: existing.id, stale: true, error: err instanceof ProviderError ? err.userMessage() : 'Refresh failed' };
  }
  const [row] = await db()<{ id: string }[]>`
    insert into people (provider, external_id, name, original_name, profile_path, biography, birthday, deathday,
                        place_of_birth, known_for_department, filmography, details_fetched_at)
    values (${provider}, ${externalId}, ${pp.name}, ${pp.originalName}, ${pp.profilePath}, ${pp.biography}, ${pp.birthday},
            ${pp.deathday}, ${pp.placeOfBirth}, ${pp.knownForDepartment}, ${db().json(pp.filmography as never)}, now())
    on conflict (provider, external_id) do update set
      name = excluded.name, original_name = coalesce(excluded.original_name, people.original_name),
      profile_path = coalesce(excluded.profile_path, people.profile_path), biography = excluded.biography,
      birthday = excluded.birthday, deathday = excluded.deathday, place_of_birth = excluded.place_of_birth,
      known_for_department = excluded.known_for_department, filmography = excluded.filmography, details_fetched_at = now()
    returning id`;
  return { personId: row.id, stale: false, error: null };
}
