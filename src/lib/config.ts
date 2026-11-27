// Change the product name here. Everything user-facing reads from this file.
export const APP_NAME = 'WeekndBinge';
export const APP_TAGLINE = 'Everything you watch, kept.';
export const APP_DESCRIPTION =
  'A private journal for the films and series you watch: search, save, rate, write, and find them again.';

export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

export const TMDB_ATTRIBUTION =
  'This product uses the TMDB API but is not endorsed or certified by TMDB.';

export const STATUSES = ['plan_to_watch', 'watching', 'completed', 'on_hold', 'dropped'] as const;
export type WatchStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<WatchStatus, string> = {
  plan_to_watch: 'Plan to watch',
  watching: 'Watching',
  completed: 'Completed',
  on_hold: 'On hold',
  dropped: 'Dropped',
};

export const STATUS_SHORT: Record<WatchStatus, string> = {
  plan_to_watch: 'Planned',
  watching: 'Watching',
  completed: 'Completed',
  on_hold: 'On hold',
  dropped: 'Dropped',
};
