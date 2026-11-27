/** Starts a production server against a fresh e2e database in demo mode (sample data, demo sign-in). */
import postgres from 'postgres';
import { spawn } from 'node:child_process';
import { migrate } from './migrate';

const url = process.env.E2E_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/stub_e2e';

async function main() {
  const u = new URL(url);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const sql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  await sql.unsafe(`drop database if exists "${u.pathname.slice(1)}" with (force)`);
  await sql.unsafe(`create database "${u.pathname.slice(1)}"`);
  await sql.end();
  await migrate(url, { local: true, log: () => {} });
  const child = spawn('npx', ['next', 'start', '-p', process.env.E2E_PORT ?? '3100'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: url,
      STUB_ALLOW_DEMO: 'true',
      STUB_DISABLE_RATE_LIMIT: 'true',
      NEXT_PUBLIC_SUPABASE_URL: '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
      TMDB_READ_ACCESS_TOKEN: '',
      TMDB_API_KEY: '',
    },
  });
  const stop = () => child.kill('SIGTERM');
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
