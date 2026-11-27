import {
  ProviderError,
  type MediaProvider,
  type MediaType,
  type ProviderCredit,
  type ProviderPerson,
  type ProviderSeason,
  type ProviderTitle,
  type SearchPage,
  type SearchResult,
  type TitleSnapshot,
} from './types';
import { GENRE_NAMES, PEOPLE, TITLES, type FixtureSeason, type FixtureTitle } from './demo-fixtures';

const PAGE_SIZE = 20;

export function normalizeForSearch(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const personById = new Map(PEOPLE.map((p) => [p.id, p]));
const titleById = new Map(TITLES.map((t) => [t.id, t]));

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.round(days));
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function seasonEpisodes(t: FixtureTitle, s: FixtureSeason) {
  // Future seasons are anchored so that two episodes have aired and the rest are upcoming.
  const start = s.futureFromToday ? addDays(todayIso(), -(s.cadenceDays ?? 7) * 2) : s.start;
  return Array.from({ length: s.eps }, (_, i) => ({
    number: i + 1,
    name: s.n === 0 ? `Special ${i + 1}` : `Episode ${i + 1}`,
    overview: s.n === 0
      ? `Demo special ${i + 1} of ${t.title}.`
      : `Demo synopsis for ${t.title}, season ${s.n} episode ${i + 1}. Generated sample text.`,
    airDate: addDays(start, i * (s.cadenceDays ?? 7)),
    runtime: s.runtime ?? t.epRuntime ?? null,
    stillPath: null,
    externalId: `${t.id}-s${s.n}e${i + 1}`,
  }));
}

function yearOf(d: string | null | undefined) {
  return d ? Number(d.slice(0, 4)) : null;
}

function snapshotOf(t: FixtureTitle): TitleSnapshot {
  return {
    provider: 'demo',
    mediaType: t.type,
    externalId: t.id,
    title: t.title,
    originalTitle: t.original ?? t.title,
    year: yearOf(t.date),
    posterPath: null,
    originalLanguage: t.lang,
    originCountries: t.origin,
  };
}

function credit(c: { p: string; character?: string; job?: string }, order: number, isAnimation: boolean): ProviderCredit {
  const person = personById.get(c.p);
  return {
    personExternalId: c.p,
    name: person?.name ?? c.p,
    originalName: person?.original ?? null,
    profilePath: null,
    character: c.character ?? null,
    job: c.job ?? null,
    department: c.job ? person?.dept ?? 'Crew' : 'Acting',
    isVoice: !c.job && (/\(voice\)/i.test(c.character ?? '') || isAnimation),
    episodeCount: null,
    order,
  };
}

function maybeFail(op: string) {
  const fail = process.env.STUB_DEMO_FAIL;
  if (fail && (fail === 'all' || fail.split(',').includes(op))) {
    throw new ProviderError('demo', 'unavailable', `Simulated ${op} outage (STUB_DEMO_FAIL)`);
  }
}

export function createDemoProvider(): MediaProvider {
  return {
    id: 'demo',
    label: 'Demo data',
    isLive: false,

    async search(query, { type, page }): Promise<SearchPage> {
      maybeFail('search');
      const q = normalizeForSearch(query);
      if (!q) return { results: [], page: 1, totalPages: 0, totalResults: 0 };
      const results: SearchResult[] = [];
      if (type !== 'person') {
        for (const t of TITLES) {
          if (type !== 'multi' && t.type !== type) continue;
          const hay = [t.title, t.original ?? '', ...(t.alt ?? [])].map(normalizeForSearch);
          if (!hay.some((h) => h.includes(q))) continue;
          results.push({
            ...snapshotOf(t),
            kind: 'title',
            overview: t.overview,
            releaseDate: t.date,
            backdropPath: null,
            genreIds: t.genres.map((g) => `tmdb:${g}`),
            popularity: t.votes ?? 0,
            isAnimation: t.genres.includes(16),
          });
        }
      }
      if (type === 'multi' || type === 'person') {
        for (const p of PEOPLE) {
          const hay = [p.name, p.original ?? ''].map(normalizeForSearch);
          if (!hay.some((h) => h.includes(q))) continue;
          const knownFor = TITLES.filter((t) => [...t.cast, ...t.crew].some((c) => c.p === p.id)).map((t) => t.title);
          results.push({
            kind: 'person', provider: 'demo', externalId: p.id, name: p.name, profilePath: null,
            department: p.dept ?? null, knownFor: knownFor.slice(0, 3), popularity: knownFor.length * 100,
          });
        }
      }
      results.sort((a, b) => b.popularity - a.popularity);
      const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
      return {
        results: results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
        page,
        totalPages: results.length ? totalPages : 0,
        totalResults: results.length,
      };
    },

    async getTitle(mediaType: MediaType, externalId: string): Promise<ProviderTitle> {
      maybeFail('title');
      const t = titleById.get(externalId);
      if (!t || t.type !== mediaType) throw new ProviderError('demo', 'not_found', 'No such demo title');
      const isAnimation = t.genres.includes(16);
      return {
        provider: 'demo',
        mediaType,
        externalId: t.id,
        title: t.title,
        originalTitle: t.original ?? t.title,
        originalLanguage: t.lang,
        overview: t.overview,
        tagline: t.tagline ?? null,
        releaseDate: t.date,
        lastAirDate: t.lastAir ?? null,
        runtime: t.runtime ?? null,
        episodeRuntime: t.epRuntime ?? null,
        status: t.status,
        format: t.type === 'movie' ? 'Feature' : t.format ?? 'Scripted',
        numberOfSeasons: t.seasons?.filter((s) => s.n > 0).length ?? null,
        numberOfEpisodes: t.seasons?.filter((s) => s.n > 0).reduce((a, s) => a + s.eps, 0) ?? null,
        posterPath: null,
        backdropPath: null,
        voteAverage: t.score ?? null,
        voteCount: t.votes ?? null,
        homepage: null,
        genres: t.genres.map((g) => ({ id: `tmdb:${g}`, name: GENRE_NAMES[g] ?? `Genre ${g}` })),
        originCountries: t.origin,
        productionCountries: t.production ?? t.origin,
        spokenLanguages: t.spoken ?? (t.lang ? [t.lang] : []),
        altTitles: (t.alt ?? []).map((a) => ({ title: a, country: null, type: null })),
        keywordIds: t.keywords ?? [],
        externalIds: { imdb: t.imdb ?? null },
        cast: t.cast.map((c, i) => credit(c, i, isAnimation)),
        crew: t.crew.map((c, i) => credit(c, i, false)),
        seasons: (t.seasons ?? []).map((s) => {
          const eps = seasonEpisodes(t, s);
          return {
            number: s.n,
            name: s.name ?? `Season ${s.n}`,
            overview: null,
            airDate: eps[0]?.airDate ?? null,
            episodeCount: s.eps,
            posterPath: null,
          };
        }),
        videos: [],
        recommendations: (t.related ?? []).map((id) => titleById.get(id)).filter(Boolean).map((r) => snapshotOf(r!)),
        similar: [],
        episodeGroupCount: 0,
      };
    },

    async getSeason(externalId: string, seasonNumber: number): Promise<ProviderSeason> {
      maybeFail('season');
      const t = titleById.get(externalId);
      const s = t?.seasons?.find((x) => x.n === seasonNumber);
      if (!t || !s) throw new ProviderError('demo', 'not_found', 'No such demo season');
      const episodes = seasonEpisodes(t, s);
      return {
        number: s.n,
        name: s.name ?? `Season ${s.n}`,
        overview: null,
        airDate: episodes[0]?.airDate ?? null,
        posterPath: null,
        episodes,
      };
    },

    async getPerson(externalId: string): Promise<ProviderPerson> {
      maybeFail('person');
      const p = personById.get(externalId);
      if (!p) throw new ProviderError('demo', 'not_found', 'No such demo person');
      const filmography = TITLES.flatMap((t) =>
        [...t.cast, ...t.crew]
          .filter((c) => c.p === p.id)
          .map((c) => ({
            mediaType: t.type,
            externalId: t.id,
            title: t.title,
            originalTitle: t.original ?? null,
            year: yearOf(t.date),
            date: t.date,
            posterPath: null,
            character: c.character ?? null,
            job: c.job ?? null,
            department: c.job ? p.dept ?? 'Crew' : 'Acting',
            episodeCount: null,
            isVoice: /\(voice\)/i.test(c.character ?? ''),
          })),
      );
      return {
        provider: 'demo',
        externalId: p.id,
        name: p.name,
        originalName: p.original ?? null,
        profilePath: null,
        biography: p.bio ?? null,
        birthday: p.birthday ?? null,
        deathday: null,
        placeOfBirth: p.place ?? null,
        knownForDepartment: p.dept ?? null,
        filmography,
      };
    },

    async getAvailability() {
      // Demo mode never fabricates streaming availability.
      return null;
    },
  };
}
