import 'server-only';
import postgres from 'postgres';

export type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

/** Postgres timestamptz text ("2026-11-27 03:19:01.76+00") -> ISO 8601. */
export function parseTimestamp(x: string): string {
  let s = x.trim().replace(' ', 'T');
  if (/[+-]\d{2}$/.test(s)) s += ':00';
  else if (!/(Z|[+-]\d{2}:?\d{2})$/.test(s)) s += 'Z';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? x : d.toISOString();
}

function createClient(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env.local and point it at Postgres (see README).',
    );
  }
  return postgres(url, {
    // Supabase's transaction pooler (port 6543) does not support prepared statements.
    prepare: false,
    max: Number(process.env.DATABASE_POOL_SIZE ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    transform: { undefined: null },
    types: {
      // Keep calendar dates as 'YYYY-MM-DD' strings so time zones never shift a watched date.
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
      // numeric -> number (ratings, external scores)
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
      // timestamptz -> ISO string
      timestamptz: {
        to: 1184,
        from: [1184, 1114],
        serialize: (x: string | Date) => (x instanceof Date ? x.toISOString() : x),
        parse: (x: string) => parseTimestamp(x),
      },
      bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  }) as unknown as Sql;
}

const globalForDb = globalThis as unknown as { __stubSql?: Sql };

export function db(): Sql {
  if (!globalForDb.__stubSql) globalForDb.__stubSql = createClient();
  return globalForDb.__stubSql;
}

/**
 * Run `fn` as the signed-in user. Switches to the `authenticated` role with the user's id in
 * request.jwt.claims so Postgres row-level security applies on top of application filters.
 */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true)`;
    await tx`set local role authenticated`;
    return fn(tx);
  }) as Promise<T>;
}

/** Catalog and operational work that is not tied to a user (ingestion, caching, rate limits). */
export async function withService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(fn) as Promise<T>;
}
