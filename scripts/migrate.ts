/**
 * Applies SQL migrations in supabase/migrations in order and records them in _stub_migrations.
 *   npm run db:migrate            -> migrations only (use for Supabase: direct connection string)
 *   npm run db:migrate -- --local -> also applies db/local/*.sql first (local Postgres / demo mode only)
 */
import postgres from 'postgres';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from './env';

loadEnv();

export async function migrate(url: string, opts: { local: boolean; log?: (m: string) => void }) {
  const log = opts.log ?? console.log;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    if (opts.local) {
      for (const f of readdirSync('db/local').filter((f) => f.endsWith('.sql')).sort()) {
        await sql.unsafe(readFileSync(join('db/local', f), 'utf8'));
        log(`local shim: ${f}`);
      }
    }
    await sql`create table if not exists _stub_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const applied = new Set((await sql<{ name: string }[]>`select name from _stub_migrations`).map((r) => r.name));
    const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) {
      if (applied.has(f)) continue;
      const body = readFileSync(join('supabase/migrations', f), 'utf8');
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into _stub_migrations (name) values (${f})`;
      });
      log(`applied: ${f}`);
    }
    log('migrations up to date');
  } finally {
    await sql.end();
  }
}

const isMain = process.argv[1]?.endsWith('migrate.ts');
if (isMain) {
  const url = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error('Set DATABASE_URL (or DATABASE_MIGRATION_URL) first.');
    process.exit(1);
  }
  migrate(url, { local: process.argv.includes('--local') }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
