// rags.spec.ts -- g64: level 6 starts with nobody. Every tab says what's missing, the week review copes,
// debug mode keeps a hire market so the level can be played to its end.

import { test, expect, type Page } from '@playwright/test';
import { advanceWeek, finishSummary } from './helpers';
import { readFileSync } from 'node:fs';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../src/content/${path}`, import.meta.url), 'utf8'));
const LAST_WEEK: number = read('scenarios/rags.json').turnLimitWeeks;
const WORDS = read('en.json').noBand;

const SHOTS = process.env.SHOTS;   // a folder to save pictures in, when somebody wants to look
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function startRags(page: Page) {
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Play Rags to Riches' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

/** No sideways scrolling, no text under 12px and nothing to tap under 44px on the tab. */
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const bad = await page.locator('main').evaluate((main) => {
    const out: string[] = [];
    for (const el of main.querySelectorAll<HTMLElement>('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (own && parseFloat(getComputedStyle(el).fontSize) < 12) out.push(`small text: ${el.textContent}`);
      if (el.tagName === 'BUTTON' && el.getBoundingClientRect().height < 44) out.push(`small button: ${el.textContent}`);
    }
    return out;
  });
  expect(bad).toEqual([]);
}

for (const width of [375, 430]) {
  test(`every tab copes with nobody in the band (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await startRags(page);

    await expect(page.getByRole('heading', { name: WORDS.heading })).toBeVisible();
    await expect(page.locator('.place')).toHaveCount(5);
    await expect(page.getByText(WORDS.nobody)).toHaveCount(5);
    await expect(page.getByText('Chemistry')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /advert/i })).toHaveCount(0);
    await fits(page);
    await shot(page, `band-${width}`);

    for (const [tab, key] of [['Studio', 'studio'], ['Release', 'release'], ['Live', 'gigs'], ['Press', 'prFixer']] as const) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.getByRole('heading', { name: WORDS[key].title })).toBeVisible();
      await expect(page.locator('main').getByRole('button')).toHaveCount(1);
      await expect(page.locator('main').getByRole('heading', { level: 2 })).toHaveCount(0);   // no empty sections underneath
      await fits(page);
      await shot(page, `${key}-${width}`);
      await page.getByRole('button', { name: WORDS.go }).click();
      await expect(page.getByRole('heading', { name: WORDS.heading })).toBeVisible();
    }

    await page.getByRole('button', { name: 'End week' }).click();
    const anyway = page.getByRole('button', { name: 'End it anyway' });
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
    await expect(page.getByRole('heading', { name: WORDS.review.title })).toBeVisible();
    await shot(page, `review-${width}`);
    await finishSummary(page);
  });
}

test('debug mode keeps the market, so the level can be hired for and played to the end', async ({ page }) => {
  test.setTimeout(180000);
  await startRags(page);
  await page.getByRole('button', { name: 'Hire market' }).click();
  const market = page.getByRole('dialog', { name: 'Hire market' });
  await market.getByRole('button', { name: /^Hire / }).and(page.locator(':enabled')).first().click();
  await market.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.member-card')).toHaveCount(1);
  await expect(page.locator('.place')).toHaveCount(0);

  for (let week = 1; week <= LAST_WEEK; week++) {
    if (!(await page.getByRole('button', { name: 'End week' }).isVisible().catch(() => false))) break;
    await advanceWeek(page);
  }
  await expect(page.getByRole('button', { name: 'End week' })).toHaveCount(0);
  await shot(page, 'ending');
});
