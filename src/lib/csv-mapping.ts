import type { WatchStatus } from './config';
import { convertScale } from './rating';

// Pure helpers for CSV import: column guessing and row normalization. Shared by the UI and tests.

export const TARGET_FIELDS = [
  { id: 'title', label: 'Title', required: true },
  { id: 'year', label: 'Year' },
  { id: 'kind', label: 'Type (movie/series)' },
  { id: 'tmdbId', label: 'TMDB ID' },
  { id: 'status', label: 'Status' },
  { id: 'rating', label: 'Rating' },
  { id: 'favorite', label: 'Favorite' },
  { id: 'tags', label: 'Tags' },
  { id: 'collections', label: 'Collections' },
  { id: 'review', label: 'Review / quick take' },
  { id: 'notes', label: 'Notes' },
  { id: 'startedOn', label: 'Started date' },
  { id: 'completedOn', label: 'Completed date' },
  { id: 'watchedOn', label: 'Watched date' },
] as const;

export type TargetField = (typeof TARGET_FIELDS)[number]['id'];
export type Mapping = Partial<Record<TargetField, string>>;

const GUESSES: Record<TargetField, RegExp> = {
  title: /^(title|name|movie|film|show|series|original[_ ]?title|primary ?title)$/i,
  year: /^(year|release[_ ]?year|released)$/i,
  kind: /^(type|kind|media[_ ]?type|title ?type|format)$/i,
  tmdbId: /^(tmdb[_ ]?id|tmdb|tmdbid)$/i,
  status: /^(status|watch[_ ]?status|list)$/i,
  rating: /^(my[_ ]?rating|rating|your rating|score|my score|stars)$/i,
  favorite: /^(favou?rite|liked|like|fav)$/i,
  tags: /^(tags?|labels?)$/i,
  collections: /^(collections?|lists?)$/i,
  review: /^(review|quick[_ ]?take|comment)$/i,
  notes: /^(notes?|memo|private notes?)$/i,
  startedOn: /^(started|start(ed)?[_ ]?(on|date)?|date started)$/i,
  completedOn: /^(completed|finished|completed[_ ]?on|finish(ed)?[_ ]?(on|date)?|date (completed|finished))$/i,
  watchedOn: /^(watched[_ ]?(date|on)?|date ?watched|date rated|date)$/i,
};

export function guessMapping(headers: string[]): Mapping {
  const m: Mapping = {};
  const used = new Set<string>();
  for (const f of TARGET_FIELDS) {
    const h = headers.find((x) => !used.has(x) && GUESSES[f.id].test(x.trim()));
    if (h) {
      m[f.id] = h;
      used.add(h);
    }
  }
  // Common export format: "Title" plus "Original Title" — keep the display title.
  return m;
}

/** Guess the rating scale from the data so 4.5-star exports aren't read as 4.5/10. */
export function guessScale(values: string[]): 5 | 10 | 100 {
  const nums = values.map((v) => Number(String(v).replace(',', '.'))).filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return 10;
  const max = Math.max(...nums);
  if (max > 10) return 100;
  if (max <= 5) return 5;
  return 10;
}

export function parseStatus(v: string | undefined): WatchStatus | null {
  if (!v) return null;
  const s = v.trim().toLowerCase().replace(/[-_]/g, ' ');
  if (!s) return null;
  if (/^(plan|plan to watch|planned|want to watch|watchlist|to watch|ptw)$/.test(s)) return 'plan_to_watch';
  if (/^(watching|currently watching|in progress|ongoing)$/.test(s)) return 'watching';
  if (/^(completed|complete|watched|finished|seen|done)$/.test(s)) return 'completed';
  if (/^(on hold|paused|hold)$/.test(s)) return 'on_hold';
  if (/^(dropped|abandoned|stopped)$/.test(s)) return 'dropped';
  return null;
}

export function parseKind(v: string | undefined): 'movie' | 'tv' | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (/(movie|film|feature)/.test(s)) return 'movie';
  if (/(tv|series|show|drama|episode|mini|anime series|ova)/.test(s)) return 'tv';
  return null;
}

export function parseDate(v: string | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // assume M/D/YYYY (US)
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function parseList(v: string | undefined): string[] {
  if (!v) return [];
  return v.split(/[;,|]/).map((s) => s.trim()).filter(Boolean).slice(0, 30);
}

export interface NormalizedRow {
  index: number;
  title: string;
  year: number | null;
  kind: 'movie' | 'tv' | null;
  tmdbId: string | null;
  status: WatchStatus | null;
  rating: number | null;
  favorite: boolean | null;
  tags: string[];
  collections: string[];
  review: string;
  notes: string;
  startedOn: string | null;
  completedOn: string | null;
  watchedOn: string | null;
  problems: string[];
}

export function normalizeRow(row: Record<string, string>, index: number, mapping: Mapping, scale: 5 | 10 | 100): NormalizedRow {
  const get = (f: TargetField) => (mapping[f] ? row[mapping[f]!] ?? '' : '');
  const problems: string[] = [];
  const title = get('title').trim();
  if (!title && !get('tmdbId')) problems.push('No title');
  const yearRaw = get('year').trim();
  const year = /^\d{4}/.test(yearRaw) ? Number(yearRaw.slice(0, 4)) : null;
  const ratingRaw = get('rating').trim();
  const rating = ratingRaw ? convertScale(Number(ratingRaw.replace(',', '.')), scale) : null;
  if (ratingRaw && rating === null && Number(ratingRaw) !== 0) problems.push(`Unreadable rating "${ratingRaw}"`);
  const statusRaw = get('status');
  const status = parseStatus(statusRaw);
  if (statusRaw.trim() && !status) problems.push(`Unknown status "${statusRaw.trim()}" (saved as Plan to watch)`);
  const fav = get('favorite').trim().toLowerCase();
  const tmdb = get('tmdbId').trim();
  return {
    index,
    title,
    year,
    kind: parseKind(get('kind')),
    tmdbId: /^\d+$/.test(tmdb) ? tmdb : null,
    status,
    rating,
    favorite: fav ? ['1', 'yes', 'true', 'y', '♥', 'liked', 'x'].includes(fav) : null,
    tags: parseList(get('tags')),
    collections: parseList(get('collections')),
    review: get('review').trim(),
    notes: get('notes').trim(),
    startedOn: parseDate(get('startedOn')),
    completedOn: parseDate(get('completedOn')),
    watchedOn: parseDate(get('watchedOn')),
    problems,
  };
}

/** Rows that point at the same title twice within one file. */
export function findDuplicateRows(rows: NormalizedRow[]): Set<number> {
  const seen = new Map<string, number>();
  const dups = new Set<number>();
  for (const r of rows) {
    const k = r.tmdbId ? `tmdb:${r.kind}:${r.tmdbId}` : `t:${r.title.toLowerCase()}|${r.year ?? ''}|${r.kind ?? ''}`;
    if (seen.has(k)) dups.add(r.index);
    else seen.set(k, r.index);
  }
  return dups;
}
