import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { HttpError } from './auth';
import { ProviderError } from './providers/types';
import { log } from './log';

type Handler<C> = (req: Request, ctx: C) => Promise<Response | unknown>;

/** Wraps a route handler: JSON responses, consistent error shapes, redacted logging. */
export function route<C = { params: Promise<Record<string, string>> }>(fn: Handler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const result = await fn(req, ctx);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err, req);
    }
  };
}

export function errorResponse(err: unknown, req?: Request): Response {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: 'Some fields are invalid.', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
      { status: 400 },
    );
  }
  if (err instanceof ProviderError) {
    const status = err.kind === 'not_found' ? 404 : err.kind === 'rate_limited' ? 429 : 503;
    return NextResponse.json({ error: err.userMessage(), provider: err.provider, kind: err.kind }, { status });
  }
  const pgCode = (err as { code?: string })?.code;
  if (pgCode === '42501') {
    return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  }
  if (pgCode === '23505') {
    return NextResponse.json({ error: 'That already exists.' }, { status: 409 });
  }
  log.error('unhandled route error', { path: req ? new URL(req.url).pathname : undefined, err });
  return NextResponse.json({ error: 'Something went wrong on our side. Try again.' }, { status: 500 });
}

export async function readJson<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, 'Request body must be JSON.');
  }
}
