import { test, expect, type Page } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

// g10: the whole frame of a run on a seeded game, at 390 px:
// title -> new game -> briefing -> 3 weeks of actions and summaries -> save to slot 2 -> reload -> continue
// -> force a loss -> ending screen. Screenshots of each screen go to test/screens/flow-*.png.

const shot = (page: Page, name: string) => page.screenshot({ path: `test/screens/flow-${name}.png`, fullPage: true });
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

/** Advance Week, taking a screenshot of each summary card, and land back in the game (or on the ending). */
async function advanceWithShots(page: Page, label: string) {
  await page.getByRole('button', { name: 'End week' }).click();
  await shot(page, `${label}-confirm`);
  await page.getByRole('button', { name: 'End it anyway' }).click();
  // g48: the week that decides the level opens with the win or loss moment
  const moment = page.getByRole('button', { name: 'See the week ›' });
  await expect(page.getByRole('heading', { name: /in review$/ }).or(moment)).toBeVisible();
  if (await moment.isVisible()) {
    await shot(page, `${label}-moment`);
    await moment.click();
  }
  await expect(page.getByRole('heading', { name: /in review$/ })).toBeVisible();
  await noSideScroll(page);
  let n = 1;
  for (;;) {
    const card = await page.locator('article.zine-card').getAttribute('data-card');
    await shot(page, `${label}-card${n}-${card}`);
    const next = page.getByRole('button', { name: 'Next card' });
    if (!(await next.isVisible())) break;
    await next.click();
    n += 1;
  }
  await page.getByRole('button', { name: /^(On to week|See how it ended)/ }).click();
}

async function bookFirstGig(page: Page) {
  await page.getByRole('tab', { name: 'Live' }).click();
  const first = page.locator('article.venue-card').first();
  await first.getByRole('button', { name: /^Book / }).click();
  await expect(page.locator('.result-slip')).toContainText('Booked');
  await expect(page.getByRole('region', { name: "This week's plan" })).toBeVisible();
}

test('flow: title to briefing to three weeks to save, reload, continue and a loss', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  // Title: no saves yet, so there is no Continue and no Load a game (g47)
  await page.goto('/?seed=2001');
  await expect(page.getByRole('heading', { name: 'Charts and Chumps', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load a game' })).toHaveCount(0);
  await shot(page, '1-title');

  // New game: name the band, pick a difficulty (Normal is the default)
  await page.getByRole('button', { name: 'New game' }).click();

  // Level select: First Steps is open, the rest are locked, and there is no frame around it
  await expect(page.getByRole('heading', { name: 'Pick a level' })).toBeVisible();
  await expect(page.getByText('Rags to Riches')).toBeVisible();   // g64: all six levels have files now
  await expect(page.locator('header.status-bar')).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, '1a-levels');
  await page.getByRole('button', { name: 'Play First Steps' }).click();
  await expect(page.getByRole('radio', { name: /Normal/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel('Band name').fill('The Loud Pigeons');
  await shot(page, '1b-setup');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Next' }).click();

  // Briefing: the patron's letter and the goals
  await expect(page.getByText('Derek Plumley', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Get a single into the Top 20')).toBeVisible();
  await shot(page, '2-briefing');
  await page.getByRole('button', { name: 'Start the band' }).click();

  // The game: status bar, objectives drawer, big End week button
  const status = page.locator('header.status-bar');
  await expect(status).toContainText('1/24');
  await page.getByRole('button', { name: 'Open objectives' }).click();
  const drawer = page.getByRole('dialog', { name: 'Objectives' });
  await expect(drawer).toContainText('Get a single into the Top 20');
  await expect(drawer.getByText('Weeks left').first()).toBeVisible();
  await expect(drawer.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '0');
  await shot(page, '3-objectives');
  await drawer.getByRole('button', { name: 'Close' }).click();
  const advanceBox = (await page.getByRole('button', { name: 'End week' }).boundingBox())!;
  expect(advanceBox.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('header.status-bar').getByRole('button', { name: 'End week' })).toBeVisible();
  await shot(page, '4-game');

  // Week 1: buy a song and book a gig. Advance, and keep Not yet working on the confirmation first.
  await page.getByRole('tab', { name: 'Studio' }).click();
  await page.getByRole('button', { name: 'Song catalogue' }).click();
  await page.getByRole('dialog', { name: 'Song catalogue' }).getByRole('button', { name: /^Buy / }).first().click();
  await page.getByRole('button', { name: 'Close' }).click();
  await bookFirstGig(page);
  await page.getByRole('button', { name: 'End week' }).click();
  await expect(page.getByRole('dialog', { name: 'End week 1?' })).toContainText('unused');
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await advanceWithShots(page, 'week1');
  await expect(status).toContainText('2/24');

  // Weeks 2 and 3: another gig each
  for (const w of [2, 3]) {
    await bookFirstGig(page);
    await advanceWithShots(page, `week${w}`);
    await expect(status).toContainText(`${w + 1}/24`);
  }

  // Save to slot 2 from the menu
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Save your game' }).click();
  await page.getByRole('button', { name: 'Save to slot 2' }).click();
  await expect(page.getByRole('status')).toContainText('Saved to slot 2');
  await expect(page.locator('[data-slot="slot2"]')).toContainText('Week 4');
  await shot(page, '5-save');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  const cashBefore = await status.locator('.stat', { hasText: 'Cash' }).locator('.stat-value').innerText();

  // Reload: Continue picks up the autosave, same week and same cash
  await page.goto('/?seed=2001');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(status).toContainText('4/24');
  await expect(status.locator('.stat', { hasText: 'Cash' }).locator('.stat-value')).toHaveText(cashBefore);

  // Loading slot 2 from the title gives the same game
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'Load a game' }).click();
  await shot(page, '6-load');
  await page.getByRole('button', { name: 'Load slot 2' }).click();
  await expect(status).toContainText('4/24');

  // Force a loss: leave the band with next to no cash, so the wages tip it into the red
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('rock-manager', 1);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const key = store.getAllKeys();
      key.onsuccess = () => {
        for (const k of key.result) {
          const get = store.get(k);
          get.onsuccess = () => {
            const file = JSON.parse(get.result as string);
            if (file.state) file.state.cash = 5;   // g45: the campaign record lives in the same store and has no state
            store.put(JSON.stringify(file), k);
          };
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(status).toContainText('£5');
  await advanceWithShots(page, 'loss');

  // g48: the score screen: the result, the receipt, and (after going bust) only Back to title
  await expect(page.getByRole('heading', { name: 'Your score', level: 1 })).toBeVisible();
  await expect(page.getByText('First Steps · Normal · Lost')).toBeVisible();
  await expect(page.getByLabel('How the score added up')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep playing' })).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, '7-ending');
  expect((await page.getByRole('button', { name: 'Back to title' }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole('button', { name: 'Back to title' }).click();
  await expect(page.getByRole('heading', { name: 'Charts and Chumps', level: 1 })).toBeVisible();

  expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)/.test(e) && !/ERR_/.test(e))).toEqual([]);
});

test('flow: reduced motion turns the card stack into a list', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startGame(page);
  await page.getByRole('button', { name: 'End week' }).click();
  await page.getByRole('button', { name: 'End it anyway' }).click();
  await expect(page.locator('article.zine-card').first()).toBeVisible();
  expect(await page.locator('article.zine-card').count()).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('button', { name: 'Next card' })).toHaveCount(0);
  await shot(page, 'reduced-motion-list');
  await page.getByRole('button', { name: /^On to week 2/ }).click();
});

test('level select: debug mode shows the Debug stamp and its line; a normal visit does not', async ({ page }) => {
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByText('Debug', { exact: true })).toHaveCount(0);
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByText('Debug', { exact: true })).toBeVisible();
  await expect(page.getByText(/Wins here aren.t saved/)).toBeVisible();
  await shot(page, '1a-levels-debug');
});

// g45: keep playing after the level ends, and the smarter title buttons
/** Changes the saved game(s) in the browser's storage: fn gets the state and edits it. */
async function patchSaves(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((p) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('rock-manager', 1);
    open.onsuccess = () => {
      const tx = open.result.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const key = store.getAllKeys();
      key.onsuccess = () => {
        for (const k of key.result) {
          const get = store.get(k);
          get.onsuccess = () => {
            const file = JSON.parse(get.result as string);
            if (file.state) Object.assign(file.state, p);   // the campaign record has no state
            store.put(JSON.stringify(file), k);
          };
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }), patch);
}

test('keep playing: out of time offers it, free play has no limit, saves and loads back', async ({ page }) => {
  await startGame(page);
  const status = page.locator('header.status-bar');
  await advanceWeek(page);
  await patchSaves(page, { week: 24 });
  await page.goto('/?seed=2001');
  // a game has been started, so the title says Levels, not New game
  await expect(page.getByRole('button', { name: 'New game' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Levels' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(status).toContainText('24/24');
  await advanceWeek(page);

  await expect(page.getByRole('heading', { name: 'Your score', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next level' })).toHaveCount(0);
  await shot(page, 'g45-ending-timeout');
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(status).not.toContainText('/');
  await expect(status).toContainText('25');
  await expect(page.locator('.brief-strip--free')).toContainText('Free play');
  await noSideScroll(page);
  await shot(page, 'g45-free-play');

  await advanceWeek(page);
  await expect(status).toContainText('26');
  await expect(page.getByRole('button', { name: 'End week' }).first()).toBeVisible();

  // free play saved: reload, Continue, still free play
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.brief-strip--free')).toBeVisible();
  await expect(status).toContainText('26');
});

test('title: Continue after a win goes to the next level setup; no Keep playing after going bust', async ({ page }) => {
  await startGame(page);
  await advanceWeek(page);
  await patchSaves(page, { outcome: { result: 'won', cause: 'objective', week: 2, objectiveId: 'top20' } });
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Band name')).toBeVisible();
  await expect(page.getByText('Talent Show Winners')).toBeVisible();

  await patchSaves(page, { outcome: { result: 'lost', cause: 'bankrupt', week: 2 } });
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Your score', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep playing' })).toHaveCount(0);
});

// g48: the week that wins the level opens with the front-page moment, before the review cards, then the score screen
test('win moment: the splash comes first, then the week review, then the score', async ({ page }) => {
  await startGame(page);
  await advanceWeek(page);
  await patchSaves(page, { releases: [{
    id: 'rel-test', recordingIds: [], type: 'single', title: 'Shed Life', labelId: 'self', coverAppeal: 50, releaseWeek: 1,
    totalSales: 4000, weeklySales: 0, peakChartPos: 6, currentChartPos: null, hype: 40, lastWeek: 1, royaltyRate: 1, salesByWeek: [4000],
  }] });
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'End week' }).click();
  const anyway = page.getByRole('button', { name: 'End it anyway' });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();

  const splash = page.getByRole('alert');
  await expect(splash).toBeVisible();
  await expect(splash.getByRole('heading', { name: 'Garage band cracks the Top 20' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /in review$/ })).toHaveCount(0);
  await expect(page.getByText('Week 2 of 24 · Normal')).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'g48-win-moment');

  await page.getByRole('button', { name: 'See the week ›' }).click();
  await expect(page.getByRole('heading', { name: /in review$/ })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next card' });
  while (await next.isVisible().catch(() => false)) await next.click();
  await page.getByRole('button', { name: /^See how it ended/ }).click();
  await expect(page.getByRole('heading', { name: 'Your score', level: 1 })).toBeVisible();
  await expect(page.getByText('First Steps · Normal · Won')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next level' })).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'g48-score-win');
});
