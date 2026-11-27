// Ratings run 0.5–10 in 0.5 steps. `null` means unrated and is never coerced to zero.

export const RATING_MIN = 0.5;
export const RATING_MAX = 10;
export const RATING_STEP = 0.5;

export function isValidRating(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= RATING_MIN &&
    value <= RATING_MAX &&
    Math.round(value * 2) === value * 2
  );
}

/** Snap any number to the nearest valid rating, clamped to the scale. */
export function snapRating(value: number): number {
  const snapped = Math.round(value * 2) / 2;
  return Math.min(RATING_MAX, Math.max(RATING_MIN, snapped));
}

export function formatRating(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'Unrated';
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

/** Short label for screen readers. */
export function ratingAriaText(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'Unrated';
  return `${formatRating(value)} out of 10`;
}

export function parseRating(input: unknown): number | null {
  if (input === null || input === undefined || input === '') return null;
  const n = typeof input === 'number' ? input : Number(String(input).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  return snapRating(n);
}

/** Convert an external scale (e.g. 5-star) to ours. Returns null for missing/zero values. */
export function convertScale(value: number | null | undefined, max: number): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null;
  return snapRating((value / max) * 10);
}
