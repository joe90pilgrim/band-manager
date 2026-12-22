// world-tour.spec.ts -- g58: level 5 can be chosen in debug mode and played to its end: the rust bars, the old hits, and the two ways it finishes.

import { test, expect, type Page } from '@playwright/test';
import { advanceWeek } from './helpers';
import { readFileSync } from 'node:fs';

const LAST_WEEK: number = JSON.parse(readFileSync(new URL('../../src/content/scenarios/world-tour.json', import.meta.url), 'utf8')).turnLimitWeeks;

const SHOTS = process.env.SHOTS;   // a folder to save pictures in, when somebody wants to look
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };

async function startTour(page: Page) {
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Play Final World Tour' }).click();
  await shot(page, 'briefing');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

/** Changes the autosave and opens it again, so a late week or a bad mood can be looked at without playing up to it. */
async function editSave(page: Page, edit: { week?: number; mood?: number; peak?: number; catalogue?: object }) {
  await page.evaluate((e) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('rock-manager', 1);
    open.onsuccess = () => {
      const tx = open.result.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const get = store.get('save:auto');
      get.onsuccess = () => {
        const file = JSON.parse(get.result as string);
        const s = file.state;
        if (e.week) { s.week = e.week; file.meta.week = e.week; }
        if (e.catalogue) s.catalogue = e.catalogue;
        for (const m of s.band.members) if (e.mood !== undefined) m.mood = e.mood;
        if (e.peak !== undefined) { s.band.members[e.peak].skill = s.band.members[e.peak].peakSkill; s.band.members[0].skill = 50; }
        store.put(JSON.stringify(file), 'save:auto');
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }), edit);
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

for (const width of [375, 430]) {
  test(`the rust bars and the old hits fit at ${width} px`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 844 });
    await startTour(page);
    const noSideways = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    // the band: four founders with a rust bar each, no small Skill bar, and nobody to hire
    await page.getByRole('tab', { name: 'Band' }).click();
    const bars = page.locator('.rm-rust');
    await expect(bars).toHaveCount(4);
    await expect(bars.first()).toHaveAttribute('aria-valuetext', /^Skill \d+, at their best \d+\. Very rusty$/);
    await expect(page.getByRole('meter', { name: 'Skill' })).toHaveCount(4);
    await expect(page.locator('.lineup-aside')).toContainText('All four rusty');
    await expect(page.getByRole('button', { name: /hire/i })).toHaveCount(0);
    await noSideways();
    await shot(page, `band-${width}`);

    // a founder has no Fire button
    await page.locator('.lineup article.member-card').first().getByRole('button', { name: /^Manage/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('is a founder');
    await expect(sheet.getByRole('button', { name: /^Fire/ })).toHaveCount(0);
    await shot(page, `manage-${width}`);
    await page.keyboard.press('Escape');

    // the old hits, last on Release
    await page.getByRole('tab', { name: 'Release' }).click();
    const sections = page.getByRole('navigation', { name: 'Sections' }).getByRole('button');
    await expect(sections).toHaveText(['Ready', 'Deal', 'Singles', 'Old hits']);
    const tops = await sections.evaluateAll((els) => els.map((e) => ({ top: Math.round(e.getBoundingClientRect().top), h: e.getBoundingClientRect().height, right: e.getBoundingClientRect().right })));
    expect(new Set(tops.map((t) => t.top)).size).toBe(1);
    for (const t of tops) { expect(t.h).toBeGreaterThanOrEqual(44); expect(t.right).toBeLessThanOrEqual(width); }
    await expect(page.locator('.hit')).toHaveCount(6);
    await expect(page.locator('.hit').first()).toContainText('Motorway Woman');
    await noSideways();
    await shot(page, `release-${width}`);

    // the week review has them in one line, and the lift shows on Release once a show has moved it
    await page.getByRole('button', { name: 'End week' }).click();
    const anyway = page.getByRole('button', { name: 'End it anyway' });
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
    const line = page.getByText(/^Old hits paid £[\d,]+ this week \(lift ×1\)\.$/);
    const next = page.getByRole('button', { name: 'Next card' });
    await expect(page.getByRole('heading', { name: /in review$/ })).toBeVisible();
    while (!(await line.isVisible()) && await next.isVisible()) await next.click();
    await expect(line).toBeVisible();
    await shot(page, `review-${width}`);
    while (await next.isVisible().catch(() => false)) await next.click();
    await shot(page, `money-${width}`);
    await page.getByRole('button', { name: /^On to week/ }).click();
    await editSave(page, { peak: 3, catalogue: { lift: 1.4, lastLift: 1.3, liftedBy: { place: 'Rotterdam', score: 7.4, week: 1 } } });
    await page.getByRole('tab', { name: 'Band' }).click();
    await expect(page.locator('.lineup-aside')).toContainText('3 rusty');
    await expect(bars.last()).toContainText('Back to their best');
    await shot(page, `band-later-${width}`);
    await page.getByRole('tab', { name: 'Release' }).click();
    await expect(page.locator('.hits-note').first()).toContainText('Rotterdam, 7.4 out of 10.');
    await noSideways();
    await shot(page, `release-later-${width}`);
    expect(errors).toEqual([]);
  });
}

test('a miserable founder walks out, and the paper says who', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await startTour(page);
  await advanceWeek(page);
  const lost = page.getByText("All four have to finish. A founder can't be replaced, so the level ends the week one leaves.");
  for (let i = 0; i < 6; i++) {
    await editSave(page, { mood: 2 });
    await page.getByRole('button', { name: 'End week' }).click();
    const anyway = page.getByRole('button', { name: 'End it anyway' });
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
    const review = page.getByRole('heading', { name: /in review$/ });
    await expect(review.or(page.getByRole('button', { name: 'See the week ›' }))).toBeVisible();
    if (await lost.isVisible()) break;
    const next = page.getByRole('button', { name: 'Next card' });
    while (await next.isVisible().catch(() => false)) await next.click();
    await page.getByRole('button', { name: /^On to week/ }).click();
  }
  await expect(lost).toBeVisible();
  await expect(page.locator('.clipping-head')).toContainText('quits farewell tour');
  await expect(page.locator('.rm-box').first()).toContainText(/Duke|Gordon|Barry|Mona/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await shot(page, 'founder-left');
});

test('all four still there after the last week wins the level', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await startTour(page);
  await advanceWeek(page);
  await editSave(page, { week: LAST_WEEK, mood: 80 });
  await page.getByRole('button', { name: 'End week' }).click();
  const anyway = page.getByRole('button', { name: 'End it anyway' });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
  await expect(page.getByRole('button', { name: 'See the week ›' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Last night. Probably.' })).toBeVisible();
  await shot(page, 'win');
});
