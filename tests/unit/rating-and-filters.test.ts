import { describe, expect, it } from 'vitest';
import { convertScale, formatRating, isValidRating, parseRating, snapRating } from '@/lib/rating';
import { activeFilterCount, filtersToSearchParams, parseFilters } from '@/lib/filters';

describe('rating scale', () => {
  it('accepts 0.5–10 in 0.5 steps only', () => {
    expect(isValidRating(0.5)).toBe(true);
    expect(isValidRating(8.5)).toBe(true);
    expect(isValidRating(10)).toBe(true);
    expect(isValidRating(0)).toBe(false);
    expect(isValidRating(10.5)).toBe(false);
    expect(isValidRating(7.3)).toBe(false);
    expect(isValidRating(null)).toBe(false);
  });
  it('shows Unrated for missing ratings, never zero', () => {
    expect(formatRating(null)).toBe('Unrated');
    expect(formatRating(undefined)).toBe('Unrated');
    expect(formatRating(8.5)).toBe('8.5');
    expect(formatRating(9)).toBe('9');
  });
  it('treats blank and zero imports as unrated', () => {
    expect(parseRating('')).toBeNull();
    expect(parseRating('0')).toBeNull();
    expect(parseRating('7,5')).toBe(7.5);
    expect(convertScale(0, 5)).toBeNull();
    expect(convertScale(4.5, 5)).toBe(9);
    expect(convertScale(73, 100)).toBe(7.5);
    expect(snapRating(12)).toBe(10);
  });
});

describe('library filters', () => {
  it('parses combined filters from a query string', () => {
    const f = parseFilters(new URLSearchParams('kinds=tv&countries=KR&ratingMin=8&hasNotes=true&sort=rating'));
    expect(f.kinds).toEqual(['tv']);
    expect(f.countries).toEqual(['KR']);
    expect(f.ratingMin).toBe(8);
    expect(f.hasNotes).toBe(true);
    expect(f.sort).toBe('rating');
    expect(activeFilterCount(f)).toBe(4);
  });
  it('drops invalid values without discarding valid ones', () => {
    const f = parseFilters(new URLSearchParams('countries=KR&ratingMin=11&statuses=bogus'));
    expect(f.countries).toEqual(['KR']);
    expect(f.ratingMin).toBeUndefined();
    expect(f.statuses).toBeUndefined();
  });
  it('round-trips through search params', () => {
    const sp = filtersToSearchParams({ countries: ['IN'], kinds: ['movie'], hasNotes: true });
    const back = parseFilters(sp);
    expect(back.countries).toEqual(['IN']);
    expect(back.kinds).toEqual(['movie']);
    expect(back.hasNotes).toBe(true);
  });
});
