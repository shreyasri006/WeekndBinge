import 'server-only';
import { normalizeToday } from './progress';

/** The viewer's local calendar date, sent by the client so "aired today" matches their time zone. */
export function requestToday(req: Request): string {
  const url = new URL(req.url);
  return normalizeToday(req.headers.get('x-local-date') ?? url.searchParams.get('today'));
}
