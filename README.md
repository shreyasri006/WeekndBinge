# WeekndBinge

A private home for everything you watch. Search films and series from anywhere, recognize the poster, save it, rate it, write about it, track episodes, and find it again later. It's a responsive web app you can install on your phone and laptop as a PWA, and your account syncs across devices.

> The working name lives in `src/lib/config.ts` (`APP_NAME`), `public/manifest.webmanifest`, and `public/icons/`.

---

## Quick start (demo mode, ~2 minutes)

You need Node 20+ and Postgres 14+. If you don't have Postgres, `docker compose up -d` starts one.

```bash
npm install
cp .env.example .env.local          # DATABASE_URL points at local Postgres by default
npm run db:migrate:local            # schema + a small local stand-in for Supabase's auth schema
npm run dev                         # http://localhost:3000
npm run db:seed-demo                # optional, in a second terminal: fills demo@weekndbinge.local with sample data
```

With no Supabase or TMDB credentials, the app runs in **demo mode**, and the UI says so:

- **Demo sign-in.** Type any email address; there's no password. It only works in development (or with `STUB_ALLOW_DEMO=true`), and it turns off automatically once Supabase is configured.
- **Demo data.** Search covers about 27 real titles: Korean, Indian (Hindi, Telugu, Malayalam), American, anime, German, Thai, Hong Kong, and a documentary. The details are entered by hand, the episode lists are generated, and there's no artwork (the app's generated poster art shows instead). These records use the provider id `demo`, so they can never collide with real TMDB records.

## Going live: Supabase + TMDB + Vercel

All three have free tiers that are enough for personal use.

### 1. TMDB (movie and series data)
1. Create an account at themoviedb.org. Under **Settings → API**, request an API key for personal, non-commercial use.
2. Copy the **API Read Access Token** (the long one) into `TMDB_READ_ACCESS_TOKEN`.
3. Download TMDB's official logo from <https://www.themoviedb.org/about/logos-attribution> and save it as `public/tmdb-logo.svg`. The About page shows it with the required attribution text; until you add the file, it shows a plain "TMDB" label.

### 2. Supabase (database and accounts)
1. Create a project at supabase.com.
2. **Project Settings → API**: copy the Project URL into `NEXT_PUBLIC_SUPABASE_URL`, the `anon` key into `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and the `service_role` key into `SUPABASE_SERVICE_ROLE_KEY` (server-only, used for account deletion).
3. **Project Settings → Database → Connection string**:
   - Copy the *Transaction pooler* string (port 6543) into `DATABASE_URL`.
   - Copy the *Session/direct* string (port 5432) into `DATABASE_MIGRATION_URL`.
4. Run the migrations against Supabase. This uses the real auth schema; don't pass `--local`:
   ```bash
   npm run db:migrate
   ```
   (Or use the Supabase CLI: the files in `supabase/migrations/` are CLI-compatible.)
5. **Authentication → URL Configuration**: set the Site URL to your deployed URL and add `https://YOUR-DOMAIN/auth/callback` (plus `http://localhost:3000/auth/callback` for local) to Redirect URLs. Email magic links and email/password both work out of the box.

### 3. Vercel (hosting)
1. Push this repository to GitHub and import it at vercel.com/new.
2. Add every variable from `.env.example` that you've filled in, plus a random `CRON_SECRET`. Leave `STUB_ALLOW_DEMO` unset.
3. Deploy. `vercel.json` schedules a daily, bounded catalog refresh (`/api/cron/refresh`, at most 25 stale titles per run).
4. Open the site on your phone and choose **Add to Home Screen** (iOS Safari) or **Install app** (Android Chrome, desktop Chrome and Edge).

## What works where

| Capability | Where |
|---|---|
| Full app, sync across devices | Any modern browser (Chrome, Edge, Safari 16.4+, Firefox) |
| Install as an app | Android Chrome and desktop Chrome/Edge (install prompt). iOS/iPadOS Safari: Share → Add to Home Screen. Firefox desktop: no install, but the website works fully. |
| Offline: open your cached library, title pages you've visited, and recover drafts | Browsers with service workers and IndexedDB (all of the above). Private-browsing modes may clear this storage. |
| Offline queued changes (ratings, status, episodes, notes) | Same as above. Changes sync when the app is open and the connection returns. |
| Not available offline | Global search, titles you've never opened, and artwork you haven't seen yet. |
| Push notifications | Not built. "Airing soon" on Home lists upcoming episodes of shows you're watching instead. |

## Architecture

```
Next.js 15 (App Router, TypeScript)
├── UI: client components + TanStack Query (optimistic updates, persisted per account in IndexedDB)
├── API: route handlers in src/app/api/*  →  src/server/* services  →  Postgres
├── Auth: Supabase Auth (@supabase/ssr cookies); demo-mode cookie auth for local use
└── Metadata: provider adapters (src/server/providers) → ingestion (src/server/catalog.ts)
```

- **Two kinds of data, kept apart.** The *catalog* tables (`titles`, `title_identities`, `people`, `credits`, `seasons`, `episodes`, `countries`, `languages`, `genres`) are shared provider metadata. Your *personal* tables (`library_entries`, `watch_sessions`, `episode_progress`, `episode_notes`, `tags`, `collections`, `saved_views`, …) are yours. Provider refreshes only touch catalog tables, and they upsert episodes rather than deleting them, so a refresh can never erase your progress or writing.
- **Title identity** is `provider + media_type + external_id`. TMDB movie 1396 and TMDB tv 1396 are different titles. IMDb, TVDB, and Wikidata ids are stored when TMDB has them, but titles are never merged on a name match.
- **Security, twice.** Every user query runs in a transaction that switches to Postgres's `authenticated` role with your user id in `request.jwt.claims`. Row-level security policies (`supabase/migrations/…_rls.sql`) therefore apply on top of the `user_id` filters in the code. The `anon` role has no table access at all.
- **Classification is transparent.** Country, language, genre, format, and your tags are separate dimensions. Category shortcuts (Korean, Indian, American, Anime…) are documented rules shown in the app (the ⓘ next to the shortcuts):
  - "Korean" means South Korea is an *origin* country, falling back to production countries only when origin is unknown.
  - "Anime" means TMDB's anime keyword, or Animation genre plus Japanese language or a Japan origin.
  - English language never implies American.
  - Unknown values stay unknown.
  - You can correct anime status or countries per entry without changing the shared catalog.
- **Writing never gets lost.**
  - Each keystroke is mirrored to device storage first; saves are debounced.
  - Every save carries a version number. If another device saved in between, you get a choice: keep mine, use theirs, or keep both.
  - Drafts left behind by a closed tab or crash are offered back when you reopen the title.
- **Offline.**
  - A hand-written service worker (`public/sw.js`) caches the app shell, pages you've opened, and artwork you've seen.
  - API data is never cached by the service worker. The app keeps an account-scoped copy in IndexedDB.
  - Writes made offline go to an account-scoped outbox and replay in order. They're idempotent thanks to natural keys and client-generated ids.
  - Signing out clears that account's caches, drafts, and queue. Signing in as someone else on the same device clears the previous account's data first.
- **Watch diary.** Each viewing is a `watch_sessions` row. Rewatches start a new *cycle*: episode progress for earlier cycles is preserved, and current progress starts fresh. Marking something completed records a diary entry, with a date only if you gave one.
- **Statistics** count each title once in breakdowns. A partially watched series counts as "in progress", never as finished. Watch time is labeled as an estimate, and the stats page explains exactly how it's computed.
- **Recommendations and "Pick for me"** use your ratings, genre averages, collections, and TMDB's related titles. No AI service is involved, and your notes never leave the server.

### Project layout
```
src/app/(app)/…        signed-in pages: home, search, library, title, person, collections, diary, stats, pick, profile, import, add
src/app/api/…          JSON API (all routes require a session; rate limits on provider-backed routes)
src/server/…           services: catalog ingestion, library, progress, insights, portability, auth, db
src/server/providers/  tmdb.ts (live), demo.ts + demo-fixtures.ts (sample data), types.ts (normalized shapes)
src/components/…       UI: shell, cards, filters, rating control, notes editor, seasons, diary…
src/lib/…              shared logic: ratings, filters, classification rules, CSV mapping; client/ for offline + API
supabase/migrations/   schema + RLS (apply with `npm run db:migrate` or the Supabase CLI)
db/local/              LOCAL ONLY: stand-in for Supabase's auth schema and roles
tests/unit|integration|e2e
```

## Tests

```bash
npm run typecheck
npm test                 # unit + integration (needs Postgres; recreates the database named stub_test)
npm run build && npm run test:e2e   # Playwright, against a production build in demo mode (database stub_e2e)
```

- **Integration tests** run against real Postgres with the RLS policies. They cover:
  - account isolation, including raw SQL as another user
  - title identity and remakes
  - provider refreshes and outages leaving personal data intact
  - duplicate-save prevention, rating rules, and note version conflicts
  - combined filters and overlapping categories
  - episode progress, specials, unaired episodes, undo, and rewatch cycles
  - statistics rules
  - JSON round-trip and idempotent imports
  - CSV matching and commit
- **End-to-end tests** run the acceptance scenario:
  - On a phone, it searches for a Korean series, saves it as Watching, rates it 8.5, writes a note, and marks an episode.
  - On a laptop, the same account sees all of it, filters "Korean series ≥ 8", edits the note, and finds the title by a phrase from that note.
  - It also covers equivalent flows for Indian, American, and anime titles; cross-account access attempts; interrupted-draft recovery; export/delete/reimport; offline viewing with a queued change; and layout checks at phone, tablet, and desktop sizes.

Test fixtures are the clearly labeled demo dataset; no test claims to exercise live TMDB.

## Import & export
- **Export** (Profile → Your data): full JSON (re-importable, includes diary, episode progress, episode notes, collections, tags, saved views) or CSV of common fields. Text that starts with `=`, `+`, `-` or `@` is neutralized so spreadsheets don't execute it.
- **Import CSV**: map columns, pick the rating scale (5/10/100), review matches. Same-name remakes without a year are flagged "Pick the right one". Duplicates are reported, and existing entries are skipped, filled, or overwritten only by your choice.
- **Import JSON**: merge (never replaces existing notes) or overwrite. Re-running an import is safe.

## Data sources & attribution
- This product uses the TMDB API but is not endorsed or certified by TMDB. The About page shows the required notice, link, and logo slot. TMDB's API is free for non-commercial use; commercial use needs a TMDB license.
- Streaming availability is JustWatch data via TMDB, attributed wherever it's shown, with region and check date.
- Images are loaded from TMDB's image CDN and cached only in your browser. Metadata is cached in the database and refreshed after 7 days (seasons: 2 days for ongoing shows, 30 for ended ones).
- I couldn't fetch TMDB's full Terms of Use page automatically while building this, so review <https://www.themoviedb.org/api-terms-of-use> yourself, especially its caching and storage terms.

## Known limitations
- No public sharing. Everything is private; there's no share-link feature yet.
- No push or email reminders. "Airing soon" on Home lists upcoming episodes instead.
- No custom artwork uploads. Manual entries use generated poster art.
- Alternative episode orderings (TMDB "episode groups") are detected and explained, but tracking uses the default aired order.
- The live TMDB adapter is covered by unit tests with recorded response shapes. It has not run against the real API from the build environment, which had no network access to TMDB. Check search and title pages after you add your token.
- Demo sign-in is not secure by design. Never deploy with `STUB_ALLOW_DEMO=true` on a public URL.
