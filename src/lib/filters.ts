import { z } from 'zod';
import { STATUSES } from './config';

export const SORTS = ['added', 'rating', 'watched', 'updated', 'title', 'release'] as const;
export type SortKey = (typeof SORTS)[number];

export const SORT_LABEL: Record<SortKey, string> = {
  added: 'Recently added',
  rating: 'My rating',
  watched: 'Recently watched',
  updated: 'Recently updated',
  title: 'Title',
  release: 'Release date',
};

const csv = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean));

const ratingNum = z.coerce.number().min(0.5).max(10);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const boolStr = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);

export const libraryFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  kinds: csv.pipe(z.array(z.enum(['movie', 'tv']))).optional(),
  countries: csv.pipe(z.array(z.string().regex(/^[A-Z]{2}$/))).optional(),
  languages: csv.pipe(z.array(z.string().regex(/^[a-z]{2,3}$/))).optional(),
  anime: z.enum(['only', 'exclude']).optional(),
  animation: z.enum(['only', 'exclude']).optional(),
  genres: csv.pipe(z.array(z.string().max(60))).optional(),
  statuses: csv.pipe(z.array(z.enum(STATUSES))).optional(),
  ratingMin: ratingNum.optional(),
  ratingMax: ratingNum.optional(),
  rated: z.enum(['rated', 'unrated']).optional(),
  favorite: boolStr.optional(),
  tags: csv.pipe(z.array(z.string().uuid())).optional(),
  collections: csv.pipe(z.array(z.string().uuid())).optional(),
  yearFrom: z.coerce.number().int().min(1870).max(2100).optional(),
  yearTo: z.coerce.number().int().min(1870).max(2100).optional(),
  watchedFrom: dateStr.optional(),
  watchedTo: dateStr.optional(),
  hasNotes: boolStr.optional(),
  sort: z.enum(SORTS).default('added'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(60),
});

export type LibraryFilters = z.input<typeof libraryFilterSchema>;
export type ParsedLibraryFilters = z.output<typeof libraryFilterSchema>;

const FILTER_KEYS = [
  'q', 'kinds', 'countries', 'languages', 'anime', 'animation', 'genres', 'statuses', 'ratingMin',
  'ratingMax', 'rated', 'favorite', 'tags', 'collections', 'yearFrom', 'yearTo', 'watchedFrom',
  'watchedTo', 'hasNotes',
] as const;

export function parseFilters(params: URLSearchParams | Record<string, unknown>): ParsedLibraryFilters {
  const obj: Record<string, unknown> = {};
  if (params instanceof URLSearchParams) {
    params.forEach((v, k) => {
      if (v !== '') obj[k] = v;
    });
  } else {
    Object.assign(obj, params);
  }
  const parsed = libraryFilterSchema.safeParse(obj);
  if (parsed.success) return parsed.data;
  // Drop invalid keys individually instead of discarding every filter.
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const shape = (libraryFilterSchema.shape as Record<string, z.ZodTypeAny>)[k];
    if (shape && shape.safeParse(v).success) clean[k] = v;
  }
  return libraryFilterSchema.parse(clean);
}

export function filtersToSearchParams(f: Partial<ParsedLibraryFilters>): URLSearchParams {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length) sp.set(k, v.join(','));
    } else sp.set(k, String(v));
  }
  return sp;
}

export function activeFilterCount(f: Partial<ParsedLibraryFilters>): number {
  let n = 0;
  for (const k of FILTER_KEYS) {
    if (k === 'q') continue;
    const v = f[k];
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    n++;
  }
  return n;
}

export function clearFilters<T extends Partial<ParsedLibraryFilters>>(f: T): Partial<ParsedLibraryFilters> {
  return { sort: f.sort, dir: f.dir };
}

export { FILTER_KEYS };
