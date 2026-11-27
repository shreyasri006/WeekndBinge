// Classification rules. Country, language, genre, format, and personal tags are separate
// dimensions. Every shortcut below is a transparent, documented rule built on those dimensions.

export const TMDB_GENRE_ANIMATION = 'tmdb:16';
export const TMDB_GENRE_DOCUMENTARY = 'tmdb:99';
export const TMDB_KEYWORD_ANIME = 210024;

/**
 * Anime is a content classification, not a country.
 * Rule: tagged with TMDB's "anime" keyword, OR Animation genre with Japanese original language
 * or Japan as an origin country. Anything else (e.g. American animation) is animation, not anime.
 * Users can override this per library entry without changing shared metadata.
 */
export function classifyAnime(input: {
  genreIds: string[];
  originalLanguage: string | null;
  originCountries: string[];
  keywordIds: number[];
}): { isAnimation: boolean; isAnime: boolean; basis: string | null } {
  const isAnimation = input.genreIds.includes(TMDB_GENRE_ANIMATION);
  if (input.keywordIds.includes(TMDB_KEYWORD_ANIME)) {
    return { isAnimation, isAnime: true, basis: 'Tagged "anime" on TMDB' };
  }
  if (isAnimation && input.originalLanguage === 'ja') {
    return { isAnimation, isAnime: true, basis: 'Animation in Japanese' };
  }
  if (isAnimation && input.originCountries.includes('JP')) {
    return { isAnimation, isAnime: true, basis: 'Animation from Japan' };
  }
  return { isAnimation, isAnime: false, basis: null };
}

export const EUROPE = [
  'AD', 'AL', 'AT', 'BA', 'BE', 'BG', 'BY', 'CH', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB',
  'GR', 'HR', 'HU', 'IE', 'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MC', 'MD', 'ME', 'MK', 'MT', 'NL', 'NO',
  'PL', 'PT', 'RO', 'RS', 'SE', 'SI', 'SK', 'SM', 'UA', 'VA', 'XK',
];

export const INDIAN_LANGUAGES: { code: string; label: string; industry: string | null }[] = [
  { code: 'hi', label: 'Hindi', industry: 'Bollywood' },
  { code: 'ta', label: 'Tamil', industry: 'Kollywood' },
  { code: 'te', label: 'Telugu', industry: 'Tollywood' },
  { code: 'ml', label: 'Malayalam', industry: 'Mollywood' },
  { code: 'kn', label: 'Kannada', industry: 'Sandalwood' },
  { code: 'bn', label: 'Bengali', industry: null },
  { code: 'mr', label: 'Marathi', industry: null },
  { code: 'pa', label: 'Punjabi', industry: null },
];

export interface CategoryShortcut {
  id: string;
  label: string;
  rule: string; // shown to the user so the shortcut is never a black box
  filters: {
    countries?: string[];
    languages?: string[];
    anime?: 'only' | 'exclude';
    animation?: 'only' | 'exclude';
    genres?: string[];
  };
}

export const CATEGORY_SHORTCUTS: CategoryShortcut[] = [
  {
    id: 'korean',
    label: 'Korean',
    rule: 'South Korea is an origin country (or a production country when origin is unknown).',
    filters: { countries: ['KR'] },
  },
  {
    id: 'indian',
    label: 'Indian',
    rule: 'India is an origin country (or a production country when origin is unknown). Covers every Indian language and industry.',
    filters: { countries: ['IN'] },
  },
  {
    id: 'american',
    label: 'American',
    rule: 'United States is an origin country (or a production country when origin is unknown). English language alone never counts as American.',
    filters: { countries: ['US'] },
  },
  {
    id: 'anime',
    label: 'Anime',
    rule: 'Tagged "anime" on TMDB, or Animation in Japanese / from Japan. Your per-title correction wins.',
    filters: { anime: 'only' },
  },
  {
    id: 'japanese',
    label: 'Japanese',
    rule: 'Japan is an origin country. Includes live action and anime.',
    filters: { countries: ['JP'] },
  },
  {
    id: 'chinese',
    label: 'Chinese',
    rule: 'Mainland China, Hong Kong, or Taiwan is an origin country.',
    filters: { countries: ['CN', 'HK', 'TW'] },
  },
  {
    id: 'thai',
    label: 'Thai',
    rule: 'Thailand is an origin country.',
    filters: { countries: ['TH'] },
  },
  {
    id: 'european',
    label: 'European',
    rule: 'Any European country is an origin country.',
    filters: { countries: EUROPE },
  },
  {
    id: 'documentary',
    label: 'Documentary',
    rule: 'Has the Documentary genre.',
    filters: { genres: [TMDB_GENRE_DOCUMENTARY] },
  },
  {
    id: 'animation',
    label: 'Animation',
    rule: 'Has the Animation genre (anime included).',
    filters: { animation: 'only' },
  },
];

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl
  ? new Intl.DisplayNames(['en'], { type: 'region' })
  : null;
const languageNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl
  ? new Intl.DisplayNames(['en'], { type: 'language' })
  : null;

// TMDB uses a few non-ISO language codes.
const LANGUAGE_OVERRIDES: Record<string, string> = {
  cn: 'Cantonese',
  xx: 'No language',
  sh: 'Serbo-Croatian',
};

export function countryName(code: string): string {
  try {
    return regionNames?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export function languageName(code: string): string {
  if (LANGUAGE_OVERRIDES[code]) return LANGUAGE_OVERRIDES[code];
  try {
    const name = languageNames?.of(code);
    return name && name !== code ? name : code;
  } catch {
    return code;
  }
}

/** Industry label for Indian titles, derived from original language. Null when not applicable. */
export function indianIndustry(countries: string[], language: string | null): string | null {
  if (!countries.includes('IN') || !language) return null;
  const match = INDIAN_LANGUAGES.find((l) => l.code === language);
  if (!match) return null;
  return match.industry ? `${match.label} (${match.industry})` : `${match.label} cinema`;
}
