// videos.spec.ts -- g67: the video strip, the sheet, HmmTv, a first night, the win and the end of the campaign, on the
// screens Joe approved (design/g63 screens 11, 17 to 20 and 22 to 24). The saves come from the real game rules, so they
// can't go out of date.

import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer, type ViteDevServer } from 'vite';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../src/content/${path}`, import.meta.url), 'utf8'));
const EN = read('en.json');
const V = EN.videos;
const WORDS = read('scenarios/rags.en.json').videos;
const SHOTS = process.env.SHOTS;   // a folder to save pictures in, when somebody wants to look
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

type Save = Record<string, any>;
let vite: ViteDevServer;
let sim: { advanceWeek: (s: Save, ctx: unknown) => { state: Save }; ctx: unknown; base: () => Save; rules: any; videos: any };

test.beforeAll(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const bots = await vite.ssrLoadModule('/tools/bots.ts');
  const { advanceWeek } = await vite.ssrLoadModule('/src/sim/advanceWeek.ts');
  const videos = await vite.ssrLoadModule('/src/sim/videos.ts');
  const level = bots.levelById('level-6');
  const env = bots.envFor(level, 'easy');
  const ctx = bots.weekContextFor('easy', level);
  /** A band with a single out for a few weeks and no video yet. */
  const base = (): Save => {
    for (let seed = 1; seed < 200; seed++) {
      let s: Save = bots.startingGame(seed * 101, 'easy', level);
      while (!s.outcome && s.week < 24) {
        const live = s.releases.find((r: Save) => r.releaseWeek < s.week - 1 && r.lastWeek === undefined);
        if (live && s.band.members.length >= 4) {
          live.title = 'Kiosk Romance';
          return { ...s, videos: undefined, cash: 3200, releases: [live], bookings: [], promoQueue: [], objectives: {}, actionsLeft: { ...s.actionsLeft, release: 1 } };
        }
        s = advanceWeek({ ...bots.botWeek(s, bots.POLICIES.balanced, env), videos: undefined }, ctx).state;
      }
    }
    throw new Error('no run got a single out');
  };
  sim = { advanceWeek, ctx, base, rules: env.rules, videos };
});
test.afterAll(() => vite.close());

/** Puts a save (and the campaign's best scores) where Continue looks, then opens it. */
async function open(page: Page, state: Save, tab: string | null = 'Release') {
  await page.goto('/?debug=1');
  await expect(page.getByRole('button', { name: /^(New game|Levels)$/ })).toBeVisible();
  const meta = { slot: 'auto', name: state.band.name, scenarioId: state.scenarioId, week: state.week, cash: state.cash, savedAt: '2026-12-24T12:00:00.000Z' };
  const schema = state.saveSchema;
  const bests = { 'first-steps': { normal: 812 }, 'talent-show-winners': { normal: 940, easy: 700 }, 'level-3': { normal: 1105 }, 'level-4': { easy: 663 }, 'level-5': { normal: 1010 } };
  await page.evaluate(([file, campaign]) => new Promise<void>((done, fail) => {
    const req = indexedDB.open('rock-manager', 1);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(file, 'save:auto');
      tx.objectStore('saves').put(campaign, 'campaign');
      tx.oncomplete = () => { req.result.close(); done(); };
      tx.onerror = () => fail(tx.error);
    };
  }), [JSON.stringify({ format: 'rock-manager-save', schema, meta, state }), JSON.stringify({ version: 1, won: {}, bests, introduced: [] })]);
  await page.reload();
  await page.getByRole('button', { name: /^Continue/ }).click();
  if (tab) await page.getByRole('tab', { name: tab }).click();
}

/** No sideways scrolling, no text under 12px, nothing to tap under 44px. */
async function fits(page: Page, where = 'main') {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const bad = await page.locator(where).first().evaluate((root) => {
    const out: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (own && !(el instanceof SVGElement) && parseFloat(getComputedStyle(el).fontSize) < 12) out.push(`small text: ${el.textContent}`);
      if (el.tagName === 'BUTTON' && el.getBoundingClientRect().height < 44) out.push(`small button: ${el.textContent}`);
    }
    return out;
  });
  expect(bad).toEqual([]);
}

/** HmmTv is never shown in capitals. */
async function spelling(page: Page) {
  expect(await page.evaluate(() => (document.body.innerText.match(/hmm ?tv/gi) ?? []).filter((x) => x !== 'HmmTv'))).toEqual([]);
}

const endWeek = async (page: Page) => {
  await page.getByRole('button', { name: 'End week' }).click();
  const sure = page.getByRole('button', { name: 'End it anyway' });
  if (await sure.isVisible().catch(() => false)) await sure.click();
};
const film = (s: Save, strength: number, over: Save = {}): Save =>
  ({ ...s, videos: { made: [{ releaseId: s.releases[0].id, budget: 'crew', idea: 'story', madeWeek: s.week - 1, image: 50, quality: strength, strength, ...over }] } });

for (const width of [375, 430]) {
  test(`a video is made, shown and charted (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const s = sim.base();
    await open(page, s);

    // the brief: two number ones, neither of them yet
    await expect(page.locator('.brief-strip')).toContainText('No. 1 single, No. 1 video · 0 of 2');
    await page.locator('.brief-strip').click();
    const brief = page.getByRole('dialog');
    await expect(brief.getByRole('heading', { name: 'A number one single' })).toBeVisible();
    await expect(brief.getByRole('heading', { name: 'A number one video on HmmTv' })).toBeVisible();
    await expect(brief.getByText(EN.frame.objectives.noVideo)).toBeVisible();
    await spelling(page);
    await shot(page, `11-brief-${width}`);
    await brief.getByRole('button', { name: 'Close' }).click();

    // 18: no video, on the single's card
    const strip = page.locator('.vid');
    await expect(strip).toContainText(V.strip.noneLine);
    await strip.scrollIntoViewIfNeeded();
    await fits(page);
    await spelling(page);
    await page.locator('.jump-chip', { hasText: 'Singles' }).click();
    await page.waitForTimeout(400);
    await shot(page, `18a-no-video-${width}`);

    // 19: HmmTv without you on it, with ten videos all the same
    await page.locator('.jump-chip', { hasText: V.title }).click();
    await expect(page.getByRole('heading', { name: V.off.title })).toBeVisible();
    await expect(page.locator('.hrow')).toHaveCount(10);
    await page.waitForTimeout(400);
    await shot(page, `19-not-on-it-${width}`);

    // 17: the sheet
    await page.locator('.hmm-off').getByRole('button', { name: V.make }).click();
    const sheet = page.getByRole('dialog', { name: V.make });
    await expect(sheet.getByRole('radio')).toHaveCount(6);
    await expect(sheet.getByRole('radio', { name: new RegExp(`^${WORDS.budgets.director.name}`) })).toHaveAttribute('aria-disabled', 'true');
    await expect(sheet.locator('.lesson-short')).toHaveText('£5,800 short');
    await sheet.getByRole('radio', { name: new RegExp(`^${WORDS.budgets.crew.name}`) }).click();
    await sheet.getByRole('radio', { name: new RegExp(`^${WORDS.ideas.story.name}`) }).click();
    expect(await sheet.locator('.sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await fits(page, '.sheet');
    await shot(page, `17-sheet-${width}`);
    await sheet.getByRole('button', { name: V.sheet.go }).click();
    await expect(page.getByText(V.slip, { exact: true })).toBeVisible();
    await expect(strip).toContainText(V.strip.filming);
    await expect(page.locator('.hmm-off')).toContainText('is being filmed');
    await page.locator('.jump-chip', { hasText: 'Singles' }).click();
    await page.waitForTimeout(400);
    await shot(page, `18-filming-${width}`);
  });

  test(`HmmTv with the band on it (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const now = sim.base();
    const second = { ...now.releases[0], id: 'second', title: 'Tupperware Heart' };
    const s = film({ ...now, releases: [now.releases[0], second] }, 62, { madeWeek: now.week - 4 });
    s.videos.made.push({ ...s.videos.made[0], releaseId: 'second', madeWeek: now.week, quality: undefined, strength: undefined });
    await open(page, s);
    await expect(page.locator('.hrow--you')).toHaveCount(1);
    await expect(page.locator('.hrow--you')).toContainText('Kiosk Romance');
    await fits(page);
    await spelling(page);
    await page.locator('.jump-chip', { hasText: 'Singles' }).click();
    await page.waitForTimeout(400);
    await shot(page, `18c-on-air-${width}`);
    await page.locator('.jump-chip', { hasText: V.title }).click();
    await page.waitForTimeout(400);
    await shot(page, `20-hmmtv-${width}`);
  });

  test(`a first night, then the win and the end of the campaign (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const week = sim.base();
    // 22: first night, with the single still short of number one
    await open(page, film(week, 100), null);
    await endWeek(page);
    const next = page.getByRole('button', { name: 'Next card' });
    const night = page.locator('.first-night');
    while (!(await night.isVisible()) && await next.isVisible()) await next.click();
    await expect(night).toContainText('New at #1');
    await expect(night).toContainText(WORDS.presenter);
    await fits(page);
    await spelling(page);
    await page.waitForTimeout(500);
    await shot(page, `22-first-night-${width}`);

    // 23: the single has been number one already, so tonight wins it
    const ready = film(week, 100);
    ready.releases = [{ ...ready.releases[0], peakChartPos: 1 }];
    await open(page, ready, null);
    await endWeek(page);
    await expect(page.locator('.telly')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Top of the World' })).toBeVisible();
    await page.waitForTimeout(1200);
    await fits(page);
    await spelling(page);
    await shot(page, `23-win-${width}`);
    await page.getByRole('button', { name: 'See the week ›' }).click();
    while (await next.isVisible().catch(() => false)) await next.click();
    await page.getByRole('button', { name: /^See how it ended/ }).click();

    // 24: all six, with the best of each
    const six = page.locator('.six');
    await expect(six.getByRole('heading', { name: "That's all six" })).toBeVisible();
    await expect(six.locator('li')).toHaveCount(6);
    await expect(six.locator('li').nth(1)).toContainText('940');
    await expect(page.getByText(EN.frame.ending.scoreMargin)).toHaveCount(0);
    await expect(page.getByRole('button', { name: EN.frame.ending.keepPlaying })).toBeVisible();
    await expect(page.getByRole('button', { name: EN.frame.ending.toTitle })).toBeVisible();
    await fits(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/24-all-six-${width}.png`, fullPage: true });
  });
}
