// rags.spec.ts -- g64: level 6 starts with nobody. Every tab says what's missing, the week review copes,
// and the band is built by advert (g65), so the level can be played to its end.

import { test, expect, type Page } from '@playwright/test';
import { advanceWeek, finishSummary } from './helpers';
import { readFileSync } from 'node:fs';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../src/content/${path}`, import.meta.url), 'utf8'));
const LAST_WEEK: number = read('scenarios/rags.json').turnLimitWeeks;
const WORDS = read('en.json').noBand;
const AD = read('en.json').adverts;
const PLACES = Object.values(read('scenarios/rags.en.json').adverts.places) as { name: string }[];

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
    await expect(page.locator('main').getByRole('button')).toHaveCount(1);   // one thing to do while the band is empty
    await expect(page.getByRole('button', { name: AD.place })).toBeVisible();
    await expect(page.getByText('Hire market')).toHaveCount(0);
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

/** Opens the sheet with `button`, picks a job and a place, and places it. */
async function advertise(page: Page, button: string, role: string, place = 0) {
  await page.getByRole('button', { name: button, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: AD.sheet.title });
  await sheet.getByRole('radio', { name: role, exact: true }).click();
  await sheet.getByRole('radio', { name: PLACES[place].name }).click();
  await expect(sheet.getByRole('radio', { name: PLACES[place].name })).toHaveAttribute('aria-checked', 'true');
  return sheet;
}

const inbox = (page: Page) => page.getByRole('dialog', { name: /^Inbox/ });

for (const width of [375, 430]) {
  test(`an advert, its applicant and the band they start (${width}px)`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 844 });
    await startRags(page);
    await shot(page, `01-empty-${width}`);

    let sheet = await advertise(page, AD.place, 'Drums');
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await shot(page, `03-sheet-${width}`);
    await sheet.getByRole('button', { name: AD.sheet.button }).click();
    await expect(page.locator('.place--ad')).toHaveCount(1);
    await expect(page.getByText(AD.running.fresh)).toBeVisible();
    await expect(page.locator('main').getByRole('button')).toHaveCount(1);   // still one button while nobody has joined
    await fits(page);
    await shot(page, `05-placed-${width}`);

    // the job already out is off in the sheet, with the reason under it
    sheet = await advertise(page, AD.another, 'Bass', 1);
    await expect(sheet.getByRole('radio', { name: 'Drums', exact: true })).toBeDisabled();
    await expect(sheet.getByText(AD.sheet.isRunning.replace('{who}', AD.who.drums))).toBeVisible();
    await shot(page, `03b-sheet-running-${width}`);
    await sheet.getByRole('button', { name: AD.sheet.button }).click();
    await expect(page.locator('.place--ad')).toHaveCount(2);

    // out of actions: the sheet still opens, and says why nothing can be placed
    await page.getByRole('button', { name: AD.another }).click();
    await expect(page.getByText(AD.sheet.noActions)).toBeVisible();
    await expect(page.getByRole('button', { name: AD.sheet.button })).toBeDisabled();
    await page.getByRole('button', { name: 'Close' }).click();

    // end weeks until somebody writes in; the review says how it went each time
    for (let week = 0; week < 3; week++) {
      await page.getByRole('button', { name: 'End week' }).click();
      const anyway = page.getByRole('button', { name: 'End it anyway' });
      if (await anyway.isVisible().catch(() => false)) await anyway.click();
      const card = page.locator('[data-card="adverts"]');
      await expect(card).toBeVisible();
      await expect(card.locator('.advert-row')).toHaveCount(2);
      await shot(page, `09-review-${week}-${width}`);
      const wrote = await card.getByRole('heading', { name: AD.review.post }).isVisible();
      await finishSummary(page);
      if (wrote) break;
    }

    await page.getByRole('button', { name: /^Inbox/ }).click();
    const applicant = inbox(page).locator('.applicant');
    // letters that haven't been read come first
    while (!(await applicant.isVisible())) await inbox(page).getByRole('button', { name: 'Next card' }).last().click();
    expect(await inbox(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(applicant.locator('.applicant-letter')).toBeVisible();
    await applicant.scrollIntoViewIfNeeded();
    await shot(page, `07-applicant-${width}`);
    const name = await applicant.locator('h3').innerText();
    await applicant.getByRole('radio', { name: new RegExp(`^${AD.applicant.takeOn}`) }).click();
    const close = page.getByRole('button', { name: 'Close' });
    if (await close.isVisible().catch(() => false)) await close.click();

    await page.getByRole('tab', { name: 'Band' }).click();
    await expect(page.locator('.member-card')).toHaveCount(1);
    await expect(page.locator('.member-card h3')).toHaveText(name, { ignoreCase: true });
    await expect(page.locator('.advert-boxes .rm-box')).toHaveCount(3);
    await expect(page.locator('.place').getByRole('button', { name: /^Advertise for/ })).toHaveCount(await page.locator('.place:not(.place--ad)').count());
    await fits(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/06-part-built-${width}.png`, fullPage: true });

    // g66: the look (design/g63 screens 11 to 15)
    const IM = read('en.json').image;
    const LOOKS = read('scenarios/rags.en.json').image.looks;
    await page.locator('.jump-chip', { hasText: IM.title }).click();
    await expect(page.getByText(IM.none)).toBeVisible();
    await expect(page.getByRole('meter')).toHaveCount(2);
    await fits(page);
    await shot(page, `12-look-${width}`);

    await page.getByRole('button', { name: 'End week' }).click();   // for a fresh Band action
    const sure = page.getByRole('button', { name: 'End it anyway' });
    if (await sure.isVisible().catch(() => false)) await sure.click();
    await finishSummary(page);
    await page.getByRole('tab', { name: 'Band' }).click();
    await page.locator('.jump-chip', { hasText: IM.title }).click();
    await page.getByRole('button', { name: IM.sortOut, exact: true }).click();
    const look = page.getByRole('dialog', { name: IM.sheet.title });
    await look.getByRole('radio', { name: new RegExp(`^${IM.sheet.diy}`) }).click();
    await look.getByRole('radio', { name: new RegExp(`^${LOOKS.frillsEyeliner.name}`) }).click();
    await expect(look.locator('.lookpick img')).toHaveCount(6);
    expect(await look.locator('.sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await look.locator('.lookpick').evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth))).toBe(true);
    await shot(page, `13-diy-${width}`);
    await look.getByRole('button', { name: IM.sheet.wear }).click();
    await expect(page.getByText(IM.slip, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: IM.change })).toBeVisible();
    await shot(page, `15-result-${width}`);
    await fits(page);

    await page.locator('.brief-strip').click();
    const brief = page.getByRole('dialog');
    await expect(brief.getByText(IM.howYoureDoing)).toBeVisible();
    expect(await brief.locator('.sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const sortOut = brief.getByRole('button', { name: new RegExp(`^${IM.sortOut}`) });
    await sortOut.scrollIntoViewIfNeeded();
    await shot(page, `11-brief-${width}`);
    await brief.getByRole('button', { name: 'Close' }).click();

    // from another tab, the brief's button opens the Band tab at the look
    await page.getByRole('tab', { name: 'Studio' }).click();
    await page.locator('.brief-strip').click();
    await sortOut.click();
    await expect(page.getByRole('button', { name: IM.change })).toBeInViewport();
    await expect(page.getByRole('tab', { name: 'Band' })).toHaveAttribute('aria-selected', 'true');
    await page.locator('.jump-chip', { hasText: 'Lineup' }).click();

    // an empty place's own button opens the sheet with that job picked
    await page.getByRole('button', { name: AD.advertiseLabel.replace('{who}', AD.who.keys) }).click();
    await expect(page.getByRole('radio', { name: 'Keys', exact: true })).toHaveAttribute('aria-checked', 'true');
    await shot(page, `06b-sheet-filled-${width}`);
  });
}

test('the level can be hired for by advert and played to the end', async ({ page }) => {
  test.setTimeout(180000);
  await startRags(page);
  await (await advertise(page, AD.place, 'Vocals')).getByRole('button', { name: AD.sheet.button }).click();
  for (let week = 1; week <= LAST_WEEK; week++) {
    if (!(await page.getByRole('button', { name: 'End week' }).isVisible().catch(() => false))) break;
    await advanceWeek(page);
  }
  await expect(page.getByRole('button', { name: 'End week' })).toHaveCount(0);
  await shot(page, 'ending');
});
