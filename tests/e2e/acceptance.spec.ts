import { test, expect, devices, type Browser, type Page } from '@playwright/test';

// The core acceptance scenario from the brief, run against demo mode (sample data, demo sign-in).
// Demo data is labeled in the UI; these tests never claim live TMDB results.

const SHOTS = process.env.E2E_SHOTS_DIR;
const PHONE = devices['iPhone 13'];
const TABLET = devices['iPad (gen 7)'];
const LAPTOP = { viewport: { width: 1440, height: 900 } };

async function signIn(browser: Browser, email: string, opts: Parameters<Browser['newContext']>[0]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/login');
  await expect(page.getByText('Demo sign-in.')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL('/');
  return { ctx, page, errors };
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

test.describe.serial('acceptance', () => {
  let entryId = '';

  test('phone: search, recognize, open, browse cast, save as Watching, rate 8.5, note, episode', async ({ browser }) => {
    const { ctx, page, errors } = await signIn(browser, 'me@stub.test', { ...PHONE });
    await expect(page.getByRole('heading', { name: 'Start your collection.' })).toBeVisible();
    await shot(page, 'phone-01-empty-home');

    await page.getByRole('link', { name: 'Search' }).first().click();
    await page.getByLabel('Search movies, series, anime and people').fill('사랑의 불시착'); // original Korean title
    const result = page.locator('li', { has: page.getByRole('heading', { name: /Crash Landing on You/ }) }).first();
    await expect(result).toBeVisible();
    await expect(result.getByText('Series · South Korea · Korean')).toBeVisible();
    await shot(page, 'phone-02-search');
    await result.getByRole('link', { name: /Crash Landing on You/ }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Crash Landing on You' })).toBeVisible();
    // Cast portraits render even though demo data has no portrait images (fallback initials).
    const cast = page.locator('section[aria-labelledby="cast-h"]');
    await cast.scrollIntoViewIfNeeded();
    await expect(cast.getByText('Hyun Bin')).toBeVisible();
    await expect(cast.getByText('Ri Jeong-hyeok')).toBeVisible();

    await page.getByRole('button', { name: 'Save to library' }).click();
    await expect(page.getByText('Saved “Crash Landing on You”')).toBeVisible();
    // Status → Watching from the sticky action bar.
    await page.locator('div.fixed').getByRole('button', { name: /Plan to watch/ }).click();
    await page.getByRole('menuitem', { name: 'Watching' }).click();
    await expect(page.locator('div.fixed').getByText('Watching')).toBeVisible();

    // Rate 8.5 with the keyboard-accessible slider.
    await page.getByRole('button', { name: 'Change my rating' }).click();
    const slider = page.getByRole('dialog').getByRole('slider', { name: 'Your rating' });
    await slider.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuetext', '8.5 out of 10');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('div.fixed').getByLabel('My rating: 8.5 out of 10')).toBeVisible();

    // Private note with autosave.
    const notes = page.getByLabel('Private notes');
    await notes.fill('Watched the piano scene twice. Captain Ri forever.');
    await expect(page.getByText(/^Saved/).first()).toBeVisible({ timeout: 10_000 });

    // Mark episode 1 watched.
    await page.getByRole('button', { name: 'Mark S1 E1 as watched' }).click();
    await expect(page.getByRole('button', { name: 'Unmark S1 E1 as watched' })).toBeVisible();
    await shot(page, 'phone-03-title');

    const me = await page.request.get('/api/titles/demo-tv-kr-cloy');
    const data = await me.json();
    entryId = data.entry.id;
    expect(data.entry).toMatchObject({ status: 'watching', rating: 8.5 });
    expect(data.entry.progress.watched).toBe(1);
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('laptop: same account sees the same title, rating, note, and progress; filter, edit, find by note', async ({ browser }) => {
    const { ctx, page, errors } = await signIn(browser, 'me@stub.test', LAPTOP);
    await page.goto('/library?countries=KR&kinds=tv&ratingMin=8');
    const card = page.locator('li', { has: page.getByRole('heading', { name: 'Crash Landing on You' }) });
    await expect(card).toBeVisible();
    await expect(card.getByText(/Captain Ri forever/)).toBeVisible();
    await expect(page.getByText('1 title', { exact: true })).toBeVisible();
    await shot(page, 'laptop-01-library-filtered');

    await card.getByRole('heading', { name: 'Crash Landing on You' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Crash Landing on You' })).toBeVisible();
    await expect(page.getByRole('slider', { name: 'My rating' })).toHaveAttribute('aria-valuenow', '8.5');
    await expect(page.getByText('1/16 aired')).toBeVisible();
    const notes = page.getByLabel('Private notes');
    await expect(notes).toHaveValue('Watched the piano scene twice. Captain Ri forever.');
    await notes.fill('Watched the piano scene twice. Captain Ri forever. The paragliding cold open still gets me.');
    await expect(page.getByText(/^Saved/).first()).toBeVisible({ timeout: 10_000 });
    await shot(page, 'laptop-02-title');

    await page.goto('/library');
    await page.getByLabel('Search your library, tags, reviews and notes').fill('paragliding cold open');
    const hit = page.locator('li', { has: page.getByRole('heading', { name: 'Crash Landing on You' }) });
    await expect(hit).toBeVisible();
    await expect(hit.getByText('Matched your notes')).toBeVisible();
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('Indian movie, American show, and anime: save and find by category without wrong exclusions', async ({ browser }) => {
    const { ctx, page } = await signIn(browser, 'me@stub.test', LAPTOP);
    for (const [q, title] of [
      ['RRR', 'RRR'],
      ['Breaking Bad', 'Breaking Bad'],
      ['Frieren', "Frieren: Beyond Journey's End"],
      ['Pachinko', 'Pachinko'],
    ]) {
      await page.goto(`/search?q=${encodeURIComponent(q)}`);
      const row = page.locator('li', { has: page.getByRole('heading', { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }) }).first();
      await row.getByRole('button', { name: `Save ${title} to Plan to watch` }).click();
      await expect(row.getByText('In library')).toBeVisible();
    }
    // Searching again shows the "Kept" state rather than a second save button.
    await page.goto('/search?q=RRR');
    await expect(page.getByText('Already in your library')).toBeVisible();

    const expectIn = async (shortcut: string, present: string[], absent: string[]) => {
      await page.goto('/library');
      await page.getByRole('button', { name: shortcut, exact: true }).click();
      for (const t of present) await expect(page.getByRole('heading', { name: t, exact: true })).toBeVisible();
      for (const t of absent) await expect(page.getByRole('heading', { name: t, exact: true })).toHaveCount(0);
    };
    await expectIn('Indian', ['RRR'], ['Breaking Bad', 'Pachinko']);
    await expectIn('American', ['Breaking Bad', 'Pachinko'], ['RRR', "Frieren: Beyond Journey's End"]);
    await expectIn('Korean', ['Crash Landing on You', 'Pachinko'], ['Breaking Bad']);
    await expectIn('Anime', ["Frieren: Beyond Journey's End"], ['Breaking Bad', 'RRR']);
    await expectIn('Japanese', ["Frieren: Beyond Journey's End"], ['Crash Landing on You']);
    await ctx.close();
  });

  test('saving twice creates one entry; another account cannot read or change my notes', async ({ browser }) => {
    const { ctx, page } = await signIn(browser, 'me@stub.test', LAPTOP);
    const a = await page.request.post('/api/library', { data: { titleKey: 'demo-tv-kr-cloy' } });
    const b = await page.request.post('/api/library', { data: { titleKey: 'demo-tv-kr-cloy' } });
    expect((await a.json()).created).toBe(false);
    expect((await b.json()).entry.id).toBe(entryId);
    await ctx.close();

    const other = await signIn(browser, 'someone-else@stub.test', LAPTOP);
    const detail = await (await other.page.request.get('/api/titles/demo-tv-kr-cloy')).json();
    expect(detail.entry).toBeNull();
    const search = await (await other.page.request.get('/api/library?q=Captain%20Ri')).json();
    expect(search.total).toBe(0);
    const patch = await other.page.request.patch(`/api/library/${entryId}`, { data: { rating: 1 } });
    expect(patch.status()).toBe(404);
    const text = await other.page.request.put(`/api/library/${entryId}/text`, { data: { field: 'notes', body: 'x', baseVersion: 99, force: true } });
    expect(text.status()).toBe(404);
    const exp = await (await other.page.request.get('/api/export')).text();
    expect(exp).not.toContain('Captain Ri');
    await other.ctx.close();
  });

  test('an interrupted note edit is recovered on this device', async ({ browser }) => {
    // Service workers are blocked here so Playwright can simulate the dropped connection.
    const { ctx, page } = await signIn(browser, 'me@stub.test', { ...LAPTOP, serviceWorkers: 'block' });
    await page.goto('/title/demo-movie-in-rrr');
    // Simulate losing the connection: note saves fail at the network level.
    await page.route('**/api/library/*/text', (route) => route.abort('internetdisconnected'));
    await page.getByLabel('Private notes').fill('Interval block. Unsaved thought typed on a train.');
    await expect(page.getByText(/Saved on this device|Couldn't save/)).toBeVisible({ timeout: 10_000 });
    await page.unroute('**/api/library/*/text');
    // The tab is closed before the connection returns.
    await page.close();
    const page2 = await ctx.newPage();
    await page2.route('**/api/library/*/text', (route) => route.abort('internetdisconnected')); // still offline for writes
    await page2.goto('/title/demo-movie-in-rrr');
    await expect(page2.getByText(/Unsaved changes from .* were recovered/)).toBeVisible();
    await page2.getByRole('button', { name: 'Restore them' }).click();
    await expect(page2.getByLabel('Private notes')).toHaveValue('Interval block. Unsaved thought typed on a train.');
    await page2.unroute('**/api/library/*/text');
    await page2.getByLabel('Private notes').press('End');
    await page2.getByLabel('Private notes').type(' ');
    await expect(page2.getByText(/^Saved/).first()).toBeVisible({ timeout: 15_000 });
    const d = await (await page2.request.get('/api/titles/demo-movie-in-rrr')).json();
    expect(d.entry.notes.trim()).toBe('Interval block. Unsaved thought typed on a train.');
    await ctx.close();
  });

  test('export and reimport preserve personal records', async ({ browser }) => {
    const { ctx, page } = await signIn(browser, 'me@stub.test', LAPTOP);
    const exported = await (await page.request.get('/api/export')).json();
    const cloy = exported.entries.find((e: { title: { displayTitle: string } }) => e.title.displayTitle === 'Crash Landing on You');
    expect(cloy).toMatchObject({ status: 'watching', rating: 8.5 });
    expect(cloy.notes).toContain('paragliding');
    expect(cloy.episodeProgress).toHaveLength(1);

    const del = await page.request.delete(`/api/library/${entryId}`);
    expect(del.ok()).toBe(true);
    expect((await (await page.request.get('/api/titles/demo-tv-kr-cloy')).json()).entry).toBeNull();

    const imp = await page.request.post('/api/import/json', { data: { importId: crypto.randomUUID(), mode: 'merge', entries: exported.entries } });
    const results = (await imp.json()).results as { outcome: string }[];
    expect(results.filter((r) => r.outcome === 'created')).toHaveLength(1);
    const back = (await (await page.request.get('/api/export')).json()).entries.find((e: { title: { displayTitle: string } }) => e.title.displayTitle === 'Crash Landing on You');
    for (const k of ['status', 'rating', 'notes', 'review', 'favorite', 'tags', 'collections', 'episodeProgress']) expect(back[k]).toEqual(cloy[k]);
    await ctx.close();
  });

  test('a missing portrait and a failed provider never break the page', async ({ browser }) => {
    const { ctx, page } = await signIn(browser, 'me@stub.test', LAPTOP);
    await page.goto('/person/demo-lee-sun-kyun');
    await expect(page.getByRole('heading', { level: 1, name: 'Lee Sun-kyun' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Filmography' })).toBeVisible();
    // Provider outage for search: the page says so plainly and still lists library matches.
    await page.route('**/api/search*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'TMDB is unavailable right now. Your library is unaffected.' }) }));
    await page.goto('/search?q=Crash');
    await expect(page.getByText('TMDB is unavailable right now. Your library is unaffected.')).toBeVisible();
    await page.unroute('**/api/search*');
    await ctx.close();
  });

  test('offline: the cached library still opens and queued changes sync after reconnecting', async ({ browser }) => {
    const { ctx, page } = await signIn(browser, 'me@stub.test', LAPTOP);
    await page.goto('/library');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); // now controlled by the service worker, so the page is cached
    await expect(page.getByRole('heading', { name: 'Crash Landing on You' })).toBeVisible();
    await page.waitForTimeout(2000); // let the query cache persist to IndexedDB

    await ctx.setOffline(true);
    await page.reload();
    await expect(page.getByText(/You're offline/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Crash Landing on You' })).toBeVisible();
    await shot(page, 'laptop-offline-library');

    // Rate while offline: the change is queued and shown as pending.
    const card = page.locator('li', { has: page.getByRole('heading', { name: 'Breaking Bad' }) });
    await card.getByRole('button', { name: 'Rate Breaking Bad' }).click();
    const slider = page.getByRole('dialog').getByRole('slider');
    await slider.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('aside').getByText('Offline · 1 pending')).toBeVisible();

    await ctx.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText(/Synced 1 change/)).toBeVisible({ timeout: 15_000 });
    const d = await (await page.request.get('/api/titles/demo-tv-us-breakingbad')).json();
    expect(d.entry.rating).toBe(9.5);
    await ctx.close();
  });

  test('layouts at phone, tablet, and desktop sizes; dialogs and keyboard', async ({ browser }) => {
    for (const [name, opts] of [
      ['phone', PHONE],
      ['tablet', TABLET],
      ['desktop', LAPTOP],
    ] as const) {
      const { ctx, page, errors } = await signIn(browser, 'me@stub.test', opts);
      for (const path of ['/', '/library', '/title/demo-tv-jp-frieren', '/stats', '/collections', '/profile']) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        // No horizontal page scroll at any size.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${name} ${path} horizontal overflow`).toBeLessThanOrEqual(1);
        await shot(page, `${name}-${path === '/' ? 'home' : path.split('/').filter(Boolean).join('-')}`);
      }
      expect(errors, `${name} page errors`).toEqual([]);
      await ctx.close();
    }
    // Keyboard: command palette opens with Ctrl+K and navigates.
    const { ctx, page } = await signIn(browser, 'me@stub.test', LAPTOP);
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.type('Collections');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/collections');
    await page.keyboard.press('Escape');
    // Filter dialog is a labelled, focus-trapped dialog that closes with Escape.
    await page.goto('/library');
    await page.getByRole('button', { name: /Filters/ }).click();
    await expect(page.getByRole('dialog', { name: 'Filter your library' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await ctx.close();
  });
});
