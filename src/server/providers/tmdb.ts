import 'server-only';
import {
  ProviderError,
  type FilmographyCredit,
  type MediaProvider,
  type MediaType,
  type ProviderCredit,
  type ProviderPerson,
  type ProviderSeason,
  type ProviderTitle,
  type SearchPage,
  type SearchResult,
  type TitleSnapshot,
  type WatchAvailability,
} from './types';
import { recordProviderRequest } from './telemetry';

// TMDB API v3. Docs: https://developer.themoviedb.org/reference/intro/getting-started
const BASE = 'https://api.themoviedb.org/3';
const TIMEOUT_MS = 8000;
const MAX_RETRIES = 2;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

export interface TmdbOptions {
  token?: string;      // API Read Access Token (preferred; sent as Bearer)
  apiKey?: string;     // v3 api_key fallback
  language?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const year = (d?: string | null) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const nonEmpty = (s?: string | null) => (s && s.trim() ? s.trim() : null);
const dateOrNull = (d?: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);

export function createTmdbProvider(opts: TmdbOptions): MediaProvider {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const language = opts.language ?? 'en-US';

  async function get(path: string, params: Record<string, string | number | boolean> = {}): Promise<Json> {
    if (!opts.token && !opts.apiKey) throw new ProviderError('tmdb', 'config', 'TMDB credentials missing');
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    if (!opts.token && opts.apiKey) url.searchParams.set('api_key', opts.apiKey);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;

    let attempt = 0;
    while (true) {
      const started = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      let res: Response;
      try {
        res = await fetchImpl(url, { headers, signal: controller.signal, cache: 'no-store' });
      } catch (err) {
        clearTimeout(timer);
        const timedOut = (err as Error)?.name === 'AbortError';
        recordProviderRequest('tmdb', path, null, false, timedOut ? 'timeout' : 'network', Date.now() - started);
        if (attempt < MAX_RETRIES && !timedOut) {
          attempt++;
          await sleep(300 * attempt);
          continue;
        }
        throw new ProviderError('tmdb', timedOut ? 'timeout' : 'unavailable', timedOut ? 'TMDB timed out' : 'TMDB unreachable');
      }
      clearTimeout(timer);
      recordProviderRequest('tmdb', path, res.status, res.ok, res.ok ? null : `http ${res.status}`, Date.now() - started);

      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after') ?? '1');
        if (attempt < MAX_RETRIES) {
          attempt++;
          await sleep(Math.min(5, Math.max(1, retryAfter)) * 1000);
          continue;
        }
        throw new ProviderError('tmdb', 'rate_limited', 'TMDB rate limited', retryAfter);
      }
      if (res.status === 404) throw new ProviderError('tmdb', 'not_found', `TMDB 404 ${path}`);
      if (res.status === 401) throw new ProviderError('tmdb', 'config', 'TMDB rejected the credentials');
      if (res.status >= 500) {
        if (attempt < MAX_RETRIES) {
          attempt++;
          await sleep(500 * attempt);
          continue;
        }
        throw new ProviderError('tmdb', 'unavailable', `TMDB ${res.status}`);
      }
      if (!res.ok) throw new ProviderError('tmdb', 'bad_response', `TMDB ${res.status}`);
      try {
        return await res.json();
      } catch {
        throw new ProviderError('tmdb', 'bad_response', 'TMDB returned invalid JSON');
      }
    }
  }

  function snapshot(r: Json, fallbackType?: MediaType): TitleSnapshot | null {
    const mediaType: MediaType | undefined = r.media_type === 'movie' || r.media_type === 'tv' ? r.media_type : fallbackType;
    if (!mediaType || r.id == null) return null;
    const isMovie = mediaType === 'movie';
    const title = nonEmpty(isMovie ? r.title : r.name) ?? nonEmpty(isMovie ? r.original_title : r.original_name);
    if (!title) return null;
    return {
      provider: 'tmdb',
      mediaType,
      externalId: String(r.id),
      title,
      originalTitle: nonEmpty(isMovie ? r.original_title : r.original_name),
      year: year(isMovie ? r.release_date : r.first_air_date),
      posterPath: r.poster_path ?? null,
      originalLanguage: nonEmpty(r.original_language),
      originCountries: Array.isArray(r.origin_country) ? r.origin_country : [],
    };
  }

  function mapSearchResult(r: Json, forcedType?: 'movie' | 'tv' | 'person'): SearchResult | null {
    const type = forcedType ?? r.media_type;
    if (type === 'person') {
      return {
        kind: 'person',
        provider: 'tmdb',
        externalId: String(r.id),
        name: r.name ?? 'Unknown',
        profilePath: r.profile_path ?? null,
        department: nonEmpty(r.known_for_department),
        knownFor: Array.isArray(r.known_for)
          ? r.known_for.map((k: Json) => k.title ?? k.name).filter(Boolean).slice(0, 3)
          : [],
        popularity: r.popularity ?? 0,
      };
    }
    if (type !== 'movie' && type !== 'tv') return null;
    const snap = snapshot({ ...r, media_type: type });
    if (!snap) return null;
    const genreIds = Array.isArray(r.genre_ids) ? r.genre_ids.map((g: number) => `tmdb:${g}`) : [];
    return {
      ...snap,
      kind: 'title',
      overview: nonEmpty(r.overview),
      releaseDate: dateOrNull(type === 'movie' ? r.release_date : r.first_air_date),
      backdropPath: r.backdrop_path ?? null,
      genreIds,
      popularity: r.popularity ?? 0,
      isAnimation: genreIds.includes('tmdb:16'),
    };
  }

  function mapCast(list: Json[], aggregate: boolean, isAnimation: boolean): ProviderCredit[] {
    return (list ?? []).map((c: Json, i: number) => {
      const character = aggregate
        ? (c.roles ?? []).map((r: Json) => r.character).filter(Boolean).join(' / ') || null
        : nonEmpty(c.character);
      return {
        personExternalId: String(c.id),
        name: c.name ?? 'Unknown',
        originalName: nonEmpty(c.original_name),
        profilePath: c.profile_path ?? null,
        character,
        job: null,
        department: 'Acting',
        isVoice: /\(voice\)/i.test(character ?? '') || isAnimation,
        episodeCount: aggregate ? c.total_episode_count ?? null : null,
        order: typeof c.order === 'number' ? c.order : i,
      };
    });
  }

  const KEY_JOBS = new Set([
    'Director', 'Creator', 'Screenplay', 'Writer', 'Novel', 'Original Story', 'Story', 'Original Music Composer',
    'Director of Photography', 'Executive Producer', 'Producer', 'Series Composition', 'Original Series Creator', 'Comic Book',
    'Characters', 'Editor', 'Animation Director', 'Author',
  ]);

  function mapCrew(list: Json[], aggregate: boolean): ProviderCredit[] {
    const out: ProviderCredit[] = [];
    (list ?? []).forEach((c: Json, i: number) => {
      const jobs: { job: string; episode_count?: number }[] = aggregate ? c.jobs ?? [] : [{ job: c.job }];
      for (const j of jobs) {
        if (!j.job || !KEY_JOBS.has(j.job)) continue;
        out.push({
          personExternalId: String(c.id),
          name: c.name ?? 'Unknown',
          originalName: nonEmpty(c.original_name),
          profilePath: c.profile_path ?? null,
          character: null,
          job: j.job,
          department: c.department ?? null,
          isVoice: false,
          episodeCount: j.episode_count ?? null,
          order: i,
        });
      }
    });
    return out.slice(0, 60);
  }

  return {
    id: 'tmdb',
    label: 'TMDB',
    isLive: true,

    async search(query, { type, page }): Promise<SearchPage> {
      const path = type === 'multi' ? '/search/multi' : `/search/${type}`;
      const data = await get(path, { query, page, include_adult: false, language });
      const results = (data.results ?? [])
        .map((r: Json) => mapSearchResult(r, type === 'multi' ? undefined : type))
        .filter(Boolean) as SearchResult[];
      return {
        results,
        page: data.page ?? page,
        totalPages: Math.min(data.total_pages ?? 1, 500),
        totalResults: data.total_results ?? results.length,
      };
    },

    async getTitle(mediaType, externalId): Promise<ProviderTitle> {
      const isMovie = mediaType === 'movie';
      const append = isMovie
        ? 'credits,videos,recommendations,similar,external_ids,keywords,alternative_titles'
        : 'aggregate_credits,credits,videos,recommendations,similar,external_ids,keywords,alternative_titles,episode_groups';
      const d = await get(`/${mediaType}/${encodeURIComponent(externalId)}`, {
        language,
        append_to_response: append,
        include_video_language: `${language.slice(0, 2)},en,null`,
      });
      const genres = (d.genres ?? []).map((g: Json) => ({ id: `tmdb:${g.id}`, name: g.name }));
      const isAnimation = genres.some((g: { id: string }) => g.id === 'tmdb:16');
      const keywordList = isMovie ? d.keywords?.keywords : d.keywords?.results;
      const altList = isMovie ? d.alternative_titles?.titles : d.alternative_titles?.results;
      const useAggregate = !isMovie && Array.isArray(d.aggregate_credits?.cast);
      const castSource = useAggregate ? d.aggregate_credits.cast : d.credits?.cast;
      const crewSource = useAggregate ? d.aggregate_credits.crew : d.credits?.crew;
      const crew = mapCrew(crewSource, useAggregate);
      if (!isMovie) {
        for (const c of d.created_by ?? []) {
          crew.unshift({
            personExternalId: String(c.id), name: c.name, originalName: nonEmpty(c.original_name), profilePath: c.profile_path ?? null,
            character: null, job: 'Creator', department: 'Writing', isVoice: false, episodeCount: null, order: -1,
          });
        }
      }
      const runtimes: number[] = Array.isArray(d.episode_run_time) ? d.episode_run_time.filter((n: number) => n > 0) : [];
      return {
        provider: 'tmdb',
        mediaType,
        externalId: String(d.id),
        title: nonEmpty(isMovie ? d.title : d.name) ?? nonEmpty(isMovie ? d.original_title : d.original_name) ?? 'Untitled',
        originalTitle: nonEmpty(isMovie ? d.original_title : d.original_name),
        originalLanguage: nonEmpty(d.original_language),
        overview: nonEmpty(d.overview),
        tagline: nonEmpty(d.tagline),
        releaseDate: dateOrNull(isMovie ? d.release_date : d.first_air_date),
        lastAirDate: isMovie ? null : dateOrNull(d.last_air_date),
        runtime: isMovie && d.runtime > 0 ? d.runtime : null,
        episodeRuntime: runtimes.length ? Math.round(runtimes.reduce((a, b) => a + b, 0) / runtimes.length) : null,
        status: nonEmpty(d.status),
        format: isMovie ? 'Feature' : nonEmpty(d.type),
        numberOfSeasons: d.number_of_seasons ?? null,
        numberOfEpisodes: d.number_of_episodes ?? null,
        posterPath: d.poster_path ?? null,
        backdropPath: d.backdrop_path ?? null,
        voteAverage: d.vote_count > 0 ? d.vote_average : null,
        voteCount: d.vote_count ?? null,
        homepage: nonEmpty(d.homepage),
        genres,
        originCountries: Array.isArray(d.origin_country) ? d.origin_country : [],
        productionCountries: (d.production_countries ?? []).map((c: Json) => c.iso_3166_1).filter(Boolean),
        spokenLanguages: (d.spoken_languages ?? []).map((l: Json) => l.iso_639_1).filter(Boolean),
        altTitles: (altList ?? []).slice(0, 40).map((a: Json) => ({
          title: a.title, country: a.iso_3166_1 ?? null, type: nonEmpty(a.type),
        })).filter((a: { title?: string }) => a.title),
        keywordIds: (keywordList ?? []).map((k: Json) => k.id),
        externalIds: {
          imdb: nonEmpty(d.external_ids?.imdb_id),
          tvdb: d.external_ids?.tvdb_id ? String(d.external_ids.tvdb_id) : null,
          wikidata: nonEmpty(d.external_ids?.wikidata_id),
        },
        cast: mapCast(castSource ?? [], useAggregate, isAnimation).slice(0, 100),
        crew,
        seasons: isMovie
          ? []
          : (d.seasons ?? []).map((s: Json) => ({
              number: s.season_number,
              name: nonEmpty(s.name),
              overview: nonEmpty(s.overview),
              airDate: dateOrNull(s.air_date),
              episodeCount: s.episode_count ?? null,
              posterPath: s.poster_path ?? null,
            })),
        videos: (d.videos?.results ?? [])
          .filter((v: Json) => v.site === 'YouTube' || v.site === 'Vimeo')
          .map((v: Json) => ({ key: v.key, site: v.site, type: v.type, name: v.name, official: Boolean(v.official) })),
        recommendations: (d.recommendations?.results ?? []).map((r: Json) => snapshot(r, mediaType)).filter(Boolean).slice(0, 20),
        similar: (d.similar?.results ?? []).map((r: Json) => snapshot(r, mediaType)).filter(Boolean).slice(0, 20),
        episodeGroupCount: d.episode_groups?.results?.length ?? 0,
      };
    },

    async getSeason(externalId, seasonNumber): Promise<ProviderSeason> {
      const d = await get(`/tv/${encodeURIComponent(externalId)}/season/${seasonNumber}`, { language });
      return {
        number: d.season_number ?? seasonNumber,
        name: nonEmpty(d.name),
        overview: nonEmpty(d.overview),
        airDate: dateOrNull(d.air_date),
        posterPath: d.poster_path ?? null,
        episodes: (d.episodes ?? []).map((e: Json) => ({
          number: e.episode_number,
          name: nonEmpty(e.name),
          overview: nonEmpty(e.overview),
          airDate: dateOrNull(e.air_date),
          runtime: e.runtime > 0 ? e.runtime : null,
          stillPath: e.still_path ?? null,
          externalId: e.id != null ? String(e.id) : null,
        })),
      };
    },

    async getPerson(externalId): Promise<ProviderPerson> {
      const d = await get(`/person/${encodeURIComponent(externalId)}`, { language, append_to_response: 'combined_credits' });
      const credits: FilmographyCredit[] = [];
      const push = (c: Json, department: string) => {
        if (c.media_type !== 'movie' && c.media_type !== 'tv') return;
        const isMovie = c.media_type === 'movie';
        const date = dateOrNull(isMovie ? c.release_date : c.first_air_date);
        credits.push({
          mediaType: c.media_type,
          externalId: String(c.id),
          title: (isMovie ? c.title : c.name) ?? 'Untitled',
          originalTitle: nonEmpty(isMovie ? c.original_title : c.original_name),
          year: year(date),
          date,
          posterPath: c.poster_path ?? null,
          character: nonEmpty(c.character),
          job: nonEmpty(c.job),
          department,
          episodeCount: c.episode_count ?? null,
          isVoice: /\(voice\)/i.test(c.character ?? ''),
        });
      };
      for (const c of d.combined_credits?.cast ?? []) push(c, 'Acting');
      for (const c of d.combined_credits?.crew ?? []) push(c, c.department ?? 'Crew');
      return {
        provider: 'tmdb',
        externalId: String(d.id),
        name: d.name ?? 'Unknown',
        originalName: null,
        profilePath: d.profile_path ?? null,
        biography: nonEmpty(d.biography),
        birthday: dateOrNull(d.birthday),
        deathday: dateOrNull(d.deathday),
        placeOfBirth: nonEmpty(d.place_of_birth),
        knownForDepartment: nonEmpty(d.known_for_department),
        filmography: credits,
      };
    },

    async getAvailability(mediaType, externalId, region): Promise<WatchAvailability | null> {
      const d = await get(`/${mediaType}/${encodeURIComponent(externalId)}/watch/providers`);
      const r = d.results?.[region];
      const list = (arr: Json[] | undefined) =>
        (arr ?? []).map((p: Json) => ({ name: p.provider_name, logoPath: p.logo_path ?? null }));
      return {
        region,
        link: r?.link ?? null,
        flatrate: list(r?.flatrate),
        rent: list(r?.rent),
        buy: list(r?.buy),
        free: [...list(r?.free), ...list(r?.ads)],
        source: 'JustWatch via TMDB',
        fetchedAt: new Date().toISOString(),
      };
    },
  };
}
