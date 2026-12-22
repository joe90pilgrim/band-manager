// christmas.spec.ts -- g52: level 4 can be chosen in debug mode, shows the date in the status bar, and lists seasonal venues with their opening dates.

import { test, expect, type Page } from '@playwright/test';
import { advanceWeek } from './helpers';
import { readFileSync } from 'node:fs';

const readJson = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
/** g55: the clinic's fee on this level: its own override, or the shared tuning's. */
const REHAB_FEE: number = readJson('../../src/content/scenarios/christmas.json').tuningOverrides.rehab?.fee ?? readJson('../../src/content/tuning.json').rehab.fee;

async function startChristmas(page: Page) {
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Play Christmas Number One' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

test('the level select lists six levels, and level 4 is playable in debug mode', async ({ page }) => {
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByText('Six jobs, each worse than the last.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play Christmas Number One' })).toBeVisible();
  await expect(page.getByText('Final World Tour')).toBeVisible();
  await expect(page.getByText('Rags to Riches')).toBeVisible();
});

test('the status bar shows the date, with no year and no "/20", and it fits at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await startChristmas(page);
  const bar = page.locator('header.status-bar');
  await expect(bar).toContainText('Wk 1');
  await expect(bar).toContainText('10 Aug');
  await expect(bar).not.toContainText('/20');
  await expect(bar).not.toContainText('2026');
  const r = await bar.evaluate((el) => ({ over: el.scrollWidth - el.clientWidth, w: document.documentElement.scrollWidth, win: window.innerWidth }));
  expect(r.over).toBeLessThanOrEqual(0);
  expect(r.w).toBeLessThanOrEqual(r.win);
  const end = (await page.getByRole('button', { name: 'End week' }).boundingBox())!;
  expect(end.x + end.width).toBeLessThanOrEqual(375);
  await expect(page.getByRole('button', { name: 'End week' })).toHaveText('End week');
  // the widest the bar gets: a two-digit date in a long month, and six-figure cash
  const widest = await bar.evaluate((el) => {
    const values = el.querySelectorAll('.stat-value');
    values[0].textContent = '30 Nov';
    values[1].textContent = '£100,000';
    return { over: el.scrollWidth - el.clientWidth, w: document.documentElement.scrollWidth };
  });
  expect(widest.over).toBeLessThanOrEqual(0);
  expect(widest.w).toBeLessThanOrEqual(375);
  await advanceWeek(page);
  await expect(bar).toContainText('Wk 2');
  await expect(bar).toContainText('17 Aug');
});

test('the Live tab lists seasonal venues with when they open, and they can\'t be booked yet', async ({ page }) => {
  await startChristmas(page);
  await page.getByRole('tab', { name: 'Live' }).click();
  const bonfire = page.getByRole('article', { name: 'Bonfire Night in the Park' });
  await expect(bonfire).toBeVisible();
  await expect(bonfire).toContainText('Opens 2 Nov');
  await expect(bonfire.getByRole('button', { name: /^Book/ })).toBeDisabled();
  const open = page.getByRole('article', { name: 'Teatime Telly Studio' });
  await expect(open).not.toContainText('Opens');
});

test('the earlier levels show the week, not a date', async ({ page }) => {
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: /^(New game|Levels)$/ }).click();
  await page.getByRole('button', { name: 'Play First Steps' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  const bar = page.locator('header.status-bar');
  await expect(bar).toContainText('1/24');
  await expect(bar).not.toContainText('Aug');
});

// g54: the clinic. Two beds, a confirm step, the away card, and nothing spills sideways at 375 or 430 px.
for (const width of [375, 430]) {
  test(`rehab: send someone, see the bed and the away card, and it fits at ${width} px`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 844 });
    await startChristmas(page);
    const noSideways = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('button')).toHaveText(['Lineup', 'Rehab']);
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Rehab' }).click();
    const clinic = page.getByRole('article', { name: 'Serenity Paddock' });
    await expect(clinic).toBeVisible();
    await expect(clinic).toContainText('Twelve acres, two beds and a very large gift shop.');
    await expect(clinic).toContainText(`£${REHAB_FEE.toLocaleString('en-GB')}`);   // g55: the level's own fee
    await expect(page.locator('#section-rehab')).toContainText('2 beds free');
    await noSideways();

    // the confirm step
    await clinic.getByRole('button', { name: 'Send someone' }).click();
    const sheet = page.getByRole('dialog', { name: 'Send to rehab' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radio')).toHaveCount(5);
    await expect(sheet).toContainText('While');
    await expect(sheet).toContainText('No early exit.');
    await expect(sheet).toContainText('Wages still due');
    await noSideways();
    // g56: the sheet slides up as it opens, and part-way through a fractional shift can make a 44 px button measure
    // 43.99998. Measure once it has settled.
    await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    for (const b of await sheet.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const chosen = sheet.getByRole('radio', { checked: true });
    await expect(chosen).toHaveCount(1);
    const name = ((await chosen.locator('span').first().textContent()) ?? '').trim();
    await sheet.getByRole('button', { name: `Send ${name}` }).click();

    // checked in: the slip, a taken bed, and the member's card turns into the away card
    await expect(page.locator('.result-slip')).toContainText('Checked in');
    await expect(page.locator('.result-slip')).toContainText('Serenity Paddock');
    await expect(page.locator('#section-rehab')).toContainText('1 bed free');
    await expect(clinic.locator('.bed--taken')).toHaveCount(1);
    await expect(page.getByText('Band actions left').locator('xpath=..').locator('strong')).toHaveText('1');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Lineup' }).click();
    await expect(page.locator('.rm-card--away')).toHaveCount(1);
    await expect(page.locator('.rm-card--away')).toContainText('Away');
    await expect(page.locator('.lineup article.member-card')).toHaveCount(4);
    await expect(page.locator('#section-lineup')).toContainText('1 away');
    await noSideways();

    // no early exit: the away member has no buttons, and the week runs
    await advanceWeek(page);
    await expect(page.locator('.rm-card--away')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

/** g56: move the autosave to another week and open it again, so the late weeks can be looked at without playing them. */
async function jumpToWeek(page: Page, week: number) {
  await page.evaluate((w) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('rock-manager', 1);
    open.onsuccess = () => {
      const tx = open.result.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      const get = store.get('save:auto');
      get.onsuccess = () => {
        const file = JSON.parse(get.result as string);
        file.state.week = w;
        file.meta.week = w;
        store.put(JSON.stringify(file), 'save:auto');
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }), week);
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

// g56: the countdown in the brief strip and the Christmas race on Release (design/g51 sections 5 and 6, screens 14 to 17)
for (const width of [375, 430]) {
  test(`the countdown and the Christmas race, and they fit at ${width} px`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 844 });
    await startChristmas(page);
    const noSideways = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const strip = page.locator('.brief-strip');
    const sections = page.getByRole('navigation', { name: 'Sections' }).getByRole('button');

    // week 1: "Christmas No. 1", the countdown, "N left", and no "0%"; one line, so the strip keeps its height
    await expect(strip.locator('.brief-main')).toHaveText('Christmas No. 1');
    await expect(strip.locator('.rm-count')).toHaveText('19 weeks to go');
    await expect(strip.locator('.brief-actions')).toHaveText(/^\d+ left ›$/);
    await expect(strip).not.toContainText('%');
    await expect(strip).toHaveAccessibleName(/19 weeks to go/);
    expect((await strip.boundingBox())!.height).toBeLessThanOrEqual(40);
    await page.getByRole('tab', { name: 'Release' }).click();
    await expect(sections).toHaveText(['Ready', 'Deal', 'Singles']);
    await expect(page.locator('#section-race')).toHaveCount(0);
    await noSideways();

    // week 17 with nothing out or recorded: the race card says so, and sends you to the Studio
    await advanceWeek(page);
    await jumpToWeek(page, 17);
    await expect(strip.locator('.rm-count')).toHaveText('3 weeks to go');
    await page.getByRole('tab', { name: 'Release' }).click();
    await expect(sections).toHaveText(['Race', 'Ready', 'Deal', 'Singles']);
    await expect(page.locator('#section-race')).toContainText('Not entered');
    const card = page.getByRole('article', { name: 'The Christmas race' });
    await expect(card).toContainText('Decided 21 Dec');
    await expect(card.locator('.rm-count')).toHaveText('3 weeks to go');
    await expect(card).toContainText('No single out');
    await expect(card).toContainText('You can’t win a race you’re not in.');
    await expect(card).toContainText('Barnaby Sprout');
    await expect(card).toContainText('Gravy for Two');
    await expect(card).toContainText('Not out yet');
    await expect(card).toContainText('Out 14 Dec, week 19');
    const go = card.getByRole('button', { name: 'Go to the Studio ›' });
    expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    for (const b of await sections.all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await noSideways();
    await go.click();
    await expect(page.getByRole('tab', { name: 'Studio' })).toHaveAttribute('aria-selected', 'true');

    // Christmas week: the tag turns red and changes its words, and the card says this is the one
    await jumpToWeek(page, 20);
    await expect(strip.locator('.rm-count--final')).toHaveText('Christmas week');
    await page.getByRole('tab', { name: 'Release' }).click();
    await expect(card.locator('.rm-count--final')).toHaveText('Christmas week');
    await expect(card).toContainText('This is the one. End the week and the Christmas chart comes out.');
    await noSideways();
    expect(errors).toEqual([]);
  });
}

test('the earlier levels have no countdown and no Christmas race', async ({ page }) => {
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: /^(New game|Levels)$/ }).click();
  await page.getByRole('button', { name: 'Play Sibling Squabbles' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
  await expect(page.locator('.rm-count')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Release' }).click();
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('button')).toHaveText(['Ready', 'Deal', 'Singles']);
  await expect(page.locator('#section-race')).toHaveCount(0);
});
