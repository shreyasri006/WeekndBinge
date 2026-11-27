// Normalized provider shapes. Adapters (TMDB, demo fixtures, future sources) map into these;
// the rest of the app never sees provider-specific JSON.

export type MediaType = 'movie' | 'tv';
export type ProviderId = 'tmdb' | 'demo';

export interface TitleSnapshot {
  provider: ProviderId;
  mediaType: MediaType;
  externalId: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  posterPath: string | null;
  originalLanguage: string | null;
  originCountries: string[];
}

export interface SearchTitleResult extends TitleSnapshot {
  kind: 'title';
  overview: string | null;
  releaseDate: string | null;
  backdropPath: string | null;
  genreIds: string[];
  popularity: number;
  isAnimation: boolean;
}

export interface SearchPersonResult {
  kind: 'person';
  provider: ProviderId;
  externalId: string;
  name: string;
  profilePath: string | null;
  department: string | null;
  knownFor: string[];
  popularity: number;
}

export type SearchResult = SearchTitleResult | SearchPersonResult;

export interface SearchPage {
  results: SearchResult[];
  page: number;
  totalPages: number;
  totalResults: number;
}

export interface ProviderCredit {
  personExternalId: string;
  name: string;
  originalName: string | null;
  profilePath: string | null;
  character: string | null;
  job: string | null;
  department: string | null;
  isVoice: boolean;
  episodeCount: number | null;
  order: number;
}

export interface ProviderSeasonSummary {
  number: number;
  name: string | null;
  overview: string | null;
  airDate: string | null;
  episodeCount: number | null;
  posterPath: string | null;
}

export interface ProviderVideo {
  key: string;
  site: string;
  type: string;
  name: string;
  official: boolean;
}

export interface ProviderTitle {
  provider: ProviderId;
  mediaType: MediaType;
  externalId: string;
  title: string;
  originalTitle: string | null;
  originalLanguage: string | null;
  overview: string | null;
  tagline: string | null;
  releaseDate: string | null;
  lastAirDate: string | null;
  runtime: number | null;
  episodeRuntime: number | null;
  status: string | null;
  format: string | null;
  numberOfSeasons: number | null;
  numberOfEpisodes: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number | null;
  voteCount: number | null;
  homepage: string | null;
  genres: { id: string; name: string }[];
  originCountries: string[];
  productionCountries: string[];
  spokenLanguages: string[];
  altTitles: { title: string; country: string | null; type: string | null }[];
  keywordIds: number[];
  externalIds: { imdb?: string | null; tvdb?: string | null; wikidata?: string | null };
  cast: ProviderCredit[];
  crew: ProviderCredit[];
  seasons: ProviderSeasonSummary[];
  videos: ProviderVideo[];
  recommendations: TitleSnapshot[];
  similar: TitleSnapshot[];
  episodeGroupCount: number;
}

export interface ProviderEpisode {
  number: number;
  name: string | null;
  overview: string | null;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
  externalId: string | null;
}

export interface ProviderSeason {
  number: number;
  name: string | null;
  overview: string | null;
  airDate: string | null;
  posterPath: string | null;
  episodes: ProviderEpisode[];
}

export interface FilmographyCredit {
  mediaType: MediaType;
  externalId: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  date: string | null;
  posterPath: string | null;
  character: string | null;
  job: string | null;
  department: string;
  episodeCount: number | null;
  isVoice: boolean;
}

export interface ProviderPerson {
  provider: ProviderId;
  externalId: string;
  name: string;
  originalName: string | null;
  profilePath: string | null;
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  knownForDepartment: string | null;
  filmography: FilmographyCredit[];
}

export interface WatchAvailability {
  region: string;
  link: string | null;
  flatrate: { name: string; logoPath: string | null }[];
  rent: { name: string; logoPath: string | null }[];
  buy: { name: string; logoPath: string | null }[];
  free: { name: string; logoPath: string | null }[];
  source: string;
  fetchedAt: string;
}

export interface MediaProvider {
  id: ProviderId;
  label: string;
  isLive: boolean;
  search(query: string, opts: { type: 'multi' | 'movie' | 'tv' | 'person'; page: number }): Promise<SearchPage>;
  getTitle(mediaType: MediaType, externalId: string): Promise<ProviderTitle>;
  getSeason(externalId: string, seasonNumber: number): Promise<ProviderSeason>;
  getPerson(externalId: string): Promise<ProviderPerson>;
  getAvailability(mediaType: MediaType, externalId: string, region: string): Promise<WatchAvailability | null>;
}

export type ProviderErrorKind = 'timeout' | 'rate_limited' | 'unavailable' | 'not_found' | 'config' | 'bad_response';

export class ProviderError extends Error {
  constructor(
    public provider: string,
    public kind: ProviderErrorKind,
    message: string,
    public retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }

  userMessage(): string {
    switch (this.kind) {
      case 'timeout':
        return `${this.provider.toUpperCase()} took too long to answer. Your library is unaffected; try again in a moment.`;
      case 'rate_limited':
        return `${this.provider.toUpperCase()} is limiting requests right now. Try again in a few seconds.`;
      case 'not_found':
        return `${this.provider.toUpperCase()} has no record for this.`;
      case 'config':
        return 'The movie database is not configured on this server.';
      default:
        return `${this.provider.toUpperCase()} is unavailable right now. Your library is unaffected.`;
    }
  }
}
