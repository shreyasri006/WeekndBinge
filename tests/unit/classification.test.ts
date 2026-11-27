import { describe, expect, it } from 'vitest';
import { classifyAnime, indianIndustry, languageName, countryName } from '@/lib/classification';

describe('anime classification', () => {
  it('Japanese animation is anime', () => {
    expect(classifyAnime({ genreIds: ['tmdb:16'], originalLanguage: 'ja', originCountries: ['JP'], keywordIds: [] }).isAnime).toBe(true);
  });
  it('American animation is animation, not anime', () => {
    const r = classifyAnime({ genreIds: ['tmdb:16'], originalLanguage: 'en', originCountries: ['US'], keywordIds: [] });
    expect(r.isAnimation).toBe(true);
    expect(r.isAnime).toBe(false);
  });
  it('the TMDB anime keyword counts regardless of country', () => {
    expect(classifyAnime({ genreIds: [], originalLanguage: 'en', originCountries: ['US'], keywordIds: [210024] }).isAnime).toBe(true);
  });
  it('live-action Japanese titles are not anime', () => {
    expect(classifyAnime({ genreIds: ['tmdb:18'], originalLanguage: 'ja', originCountries: ['JP'], keywordIds: [] }).isAnime).toBe(false);
  });
});

describe('names and industries', () => {
  it('labels Indian industries by language, not as one bucket', () => {
    expect(indianIndustry(['IN'], 'te')).toBe('Telugu (Tollywood)');
    expect(indianIndustry(['IN'], 'ml')).toBe('Malayalam (Mollywood)');
    expect(indianIndustry(['US'], 'hi')).toBeNull();
    expect(indianIndustry(['IN'], null)).toBeNull();
  });
  it('handles TMDB-specific language codes', () => {
    expect(languageName('cn')).toBe('Cantonese');
    expect(languageName('ko')).toBe('Korean');
    expect(countryName('KR')).toBe('South Korea');
  });
});
