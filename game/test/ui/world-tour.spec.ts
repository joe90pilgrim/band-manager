// world-tour.spec.ts -- g58: level 5 can be chosen in debug mode and played to its end: the rust bars, the old hits, and the two ways it finishes.

import { test, expect, type Page } from '@playwright/test';
import { advanceWeek } from './helpers';
import { readFileSync } from 'node:fs';

const LAST_WEEK: number = JSON.parse(readFileSync(new URL('../../src/content/scenarios/world-tour.json', import.meta.url), 'utf8')).turnLimitWeeks;

const SHOTS = process.env.SHOTS;   // a folder to save pictures in, when somebody wants to look
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width, height: 1500 });   // the tab scrolls inside the page, so a tall window shows all of it
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  await page.setViewportSize({ width, height });
};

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
async function editSave(page: Page, edit: { week?: number; mood?: number; peak?: number; catalogue?: object; state?: object; members?: object[] }) {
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
        Object.assign(s, e.state);
        e.members?.forEach((m, i) => Object.assign(s.band.members[i], m));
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
    await expect(page.locator('#section-lineup .section-summary')).toContainText('All four rusty');
    await expect(page.locator('.lineup').getByRole('button', { name: /hire/i })).toHaveCount(0);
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
    await expect(page.locator('#section-lineup .section-summary')).toContainText('3 rusty');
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

// ---- g60: the tour ----

const LEGS: { id: string; weeks: number; cost: number }[] = JSON.parse(readFileSync(new URL('../../src/content/scenarios/world-tour.json', import.meta.url), 'utf8')).tour.legs;
/** a leg as the save keeps it */
const leg = (i: number, start: number, over: object = {}) =>
  ({ id: LEGS[i].id, start, weeks: LEGS[i].weeks, room: 'theatre', pace: 2, travel: LEGS[i].cost, paidWeek: start - 1, wages: 1600, ...over });
/** a tour show, played if it has a score */
const show = (i: number, stop: number, week: number, score?: number, fee = 0, refund?: number) => ({
  id: `t${i}-${stop}`, week, kind: 'gig', venueId: `tour:${LEGS[i].id}:${stop}:theatre`, tour: { leg: LEGS[i].id, stop },
  ...(score === undefined ? {} : { result: {
    technicalScore: score, styleFitScore: score, crowdScore: score, reviewCap: 10, finalReviewOutOf10: score, attendance: 900, netProfit: fee - (refund ?? 0),
    hypeDelta: 0, flags: [], standoutMemberId: '', weakLinkMemberId: '', fee, ticketIncome: 0, merch: 600, costs: 0, ...(refund ? { refund } : {}),
  } }),
});
const BRITAIN = [show(0, 0, 7, 6.8, 5000), show(0, 1, 7, 6.1, 5000), show(0, 2, 8, 7, 5000), show(0, 3, 8, 6.4, 5000)];
const TIRED = [52, 48, 60, 41].map((stamina) => ({ stamina, skill: 48 }));
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const tapsAreBig = async (page: Page, scope: string) => {
  const small = await page.locator(`${scope} button:visible`).evaluateAll((els) => els.map((e) => ({ t: e.textContent, h: e.getBoundingClientRect().height })).filter((x) => x.h < 43.5));
  expect(small).toEqual([]);
};
const live = (page: Page) => page.getByRole('tab', { name: 'Live' }).click();
async function endWeek(page: Page) {
  await page.getByRole('button', { name: 'End week' }).click();
  const anyway = page.getByRole('button', { name: 'End it anyway' });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
}

for (const width of [375, 430]) {
  test(`booking a leg, going away and coming home fit at ${width} px`, async ({ page }) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 844 });
    await startTour(page);
    await advanceWeek(page);
    await expect(page.locator('.brief-strip')).toContainText('Farewell tour');

    // before the tour (design 12)
    await live(page);
    await expect(page.locator('.leg')).toHaveCount(4);
    await expect(page.locator('.leg--next')).toContainText('Britain and Ireland');
    await expect(page.locator('.tour-home')).toContainText('Latest you can set off: week');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await tapsAreBig(page, '.gigs-screen');
    await shot(page, `12-before-${width}`);

    // one leg done, a home gig in the way of the next (13, 15 and 16)
    await editSave(page, { week: 9, members: TIRED, state: { cash: 20000, tour: { legs: [leg(0, 7, { done: true })] },
      bookings: [...BRITAIN, { id: 'home-1', week: 10, kind: 'gig', venueId: 'tour-village-hall', price: 5 }] } });
    await live(page);
    await expect(page.locator('.leg--done')).toContainText('+£');
    await expect(page.locator('.tour-home')).toContainText('Between legs.');
    await shot(page, `13-halfway-${width}`);
    await page.getByRole('button', { name: 'Book Europe' }).click();
    // g61: no crew, no tour (design 17), and Hire crew goes to Band, Crew (07 to 11)
    await expect(page.locator('.fc--none')).toContainText("You can't set off without a crew");
    await expect(page.locator('.book-leg')).not.toContainText('Before you book');
    await tapsAreBig(page, '.book-leg');
    await shot(page, `17-no-crew-${width}`);
    await page.getByRole('button', { name: 'Hire crew' }).click();
    await expect(page.locator('#section-crew')).toContainText('Nobody hired');
    await expect(page.locator('.crew--empty')).toHaveCount(3);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await tapsAreBig(page, '.band-screen');
    await shot(page, `07-crew-${width}`);
    await page.getByRole('button', { name: 'Hire a tour manager' }).click();
    const hiring = page.getByRole('dialog');
    await expect(hiring).toContainText('Pat Kettle');
    await tapsAreBig(page, '[role=dialog]');
    await shot(page, `08-confirm-${width}`);
    await hiring.getByRole('button', { name: 'Hire Pat' }).click();
    await expect(page.locator('#section-crew')).toContainText('1 of 3');
    await expect(page.getByText("Pat Kettle starts this week. She's already made a list.")).toBeVisible();
    await shot(page, `09-one-${width}`);
    await page.getByRole('button', { name: 'Hire a sound engineer' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Hire Clive' }).click();
    await editSave(page, { state: { crew: ['manager', 'sound', 'roadie'] } });
    await page.getByRole('tab', { name: 'Band' }).click();
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Crew' }).click();
    await expect(page.locator('#section-crew')).toContainText('All three');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `10-all-${width}`);
    await page.getByRole('button', { name: 'Let Big Dougie go' }).click();
    await expect(page.getByRole('dialog')).toContainText('Travel goes back to full price.');
    await tapsAreBig(page, '[role=dialog]');
    await shot(page, `11-let-go-${width}`);
    await page.keyboard.press('Escape');
    await live(page);
    await page.getByRole('button', { name: 'Book Europe' }).click();
    await expect(page.locator('.book-leg')).toContainText('With your tour manager');
    await expect(page.getByRole('heading', { name: 'Book Europe' })).toBeInViewport();
    const go = page.getByRole('button', { name: /^Book Europe · £/ });
    await expect(page.locator('.clash')).toContainText('Upper Piddock Village Hall, week 10');
    await expect(go).toBeDisabled();
    await expect(page.getByRole('button', { name: 'End week' })).toBeHidden();
    await page.getByRole('radio', { name: /^Arenas/ }).click();
    await page.getByRole('button', { name: '2 shows a week' }).click();
    await expect(page.locator('.book-leg')).toContainText('give money back');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await tapsAreBig(page, '.book-leg');
    await shot(page, `16-warnings-${width}`);
    await page.getByRole('button', { name: /^Cancel .* gig$/ }).click();
    await expect(page.locator('.clash')).toHaveCount(0);
    await page.getByRole('radio', { name: /^Theatres/ }).click();
    await page.getByRole('button', { name: '1 show a week' }).click();
    await shot(page, `15-book-${width}`);
    await page.getByRole('button', { name: '2 shows a week' }).click();
    await go.click();
    await expect(page.locator('.leg--next')).toContainText('Booked');
    await shot(page, `13b-booked-${width}`);

    // on the road (18 and 20), with one show played, one gone badly, and Barry's back out
    await editSave(page, { week: 11, members: TIRED, state: { tour: { legs: [leg(0, 7, { done: true }), leg(1, 10, { out: ['start-2'] })] },
      bookings: [...BRITAIN, show(1, 0, 10, 7.4, 9100), show(1, 1, 10, 3.8, 7200, 3100), show(1, 2, 11), show(1, 3, 11)] } });
    await live(page);
    await expect(page.locator('.tour-strip')).toContainText('Home week 12');
    await expect(page.locator('.date')).toHaveCount(4);
    await expect(page.locator('.date').nth(1)).toContainText('they wanted their money back');
    await expect(page.locator('.date').nth(2)).toContainText('Without Barry: no bass');
    await expect(page.locator('.tired')).toContainText('Out: put his back out.');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await tapsAreBig(page, '.gigs-screen');
    await shot(page, `18-road-${width}`);

    // what's shut (21 and 22)
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Gigs' }).click();
    await expect(page.locator('.rm-closed')).toContainText('You can book them again from week 12.');
    await shot(page, `18b-home-gigs-${width}`);
    await page.getByRole('tab', { name: 'Band' }).click();
    await expect(page.locator('.rm-card--away')).toContainText('Put his back out');
    await expect(page.locator('#section-lineup .section-summary')).toContainText('1 out');
    await expect(page.getByRole('button', { name: /^Book .* a lesson$/ }).first()).toBeDisabled();
    await expect(page.locator('.lineup')).toContainText("On tour: lessons and rest are off until you're home in week 12.");
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `21-band-${width}`);
    // g61: nobody is let go in the middle of a leg
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Crew' }).click();
    await expect(page.getByRole('button', { name: 'Let Big Dougie go' })).toBeDisabled();
    await expect(page.locator('.crew-list')).toContainText("Not in the middle of a leg: he's driving. Let him go when you're home.");
    await shot(page, `11b-mid-leg-${width}`);
    await page.getByRole('tab', { name: 'Studio' }).click();
    await expect(page.locator('.rm-closed')).toContainText("The studio's shut");
    await expect(page.locator('.listen-row')).toHaveCount(6);
    await tapsAreBig(page, '.listen-row');
    await page.getByRole('button', { name: 'Listen to Motorway Woman' }).click();
    await expect(page.getByRole('button', { name: 'Stop Motorway Woman' })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Stop Motorway Woman' }).click();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `22-studio-${width}`);

    // pulling a show (19)
    await live(page);
    await page.getByRole('button', { name: /^Pull the .* show$/ }).first().click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Pull Düsseldorf?');
    await tapsAreBig(page, '[role=dialog]');
    await shot(page, `19-pull-${width}`);
    await sheet.getByRole('button', { name: 'Pull the show' }).click();
    await expect(page.locator('.date--pulled')).toContainText('Pulled');

    // home, and the money first in the review (23)
    await endWeek(page);
    const receipt = page.locator('.tour-review .receipt');
    await expect(receipt).toBeVisible();
    await expect(receipt).toContainText('Europe · leg 2 of 4');
    await expect(receipt).toContainText('Crew wages');
    await expect(receipt).toContainText('Paid up front, week 9');
    await expect(receipt).toContainText('Düsseldorf');
    await expect(page.locator('.refund-card')).toContainText('A ticket holder in Lyon.');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `23-review-${width}`);
    expect(errors).toEqual([]);
  });

  /** the last leg is in its last week, with every other one behind them */
  const last = (fee: number) => {
    const starts = [4, 7, 10, LAST_WEEK - LEGS[3].weeks + 1];
    return { week: LAST_WEEK, mood: 80, state: { cash: 50000, tour: { legs: LEGS.map((_, i) => leg(i, starts[i], i < 3 ? { done: true } : {})) },
      bookings: LEGS.map((_, i) => show(i, 0, starts[i], 6.5, fee)) } };
  };

  test(`the tour finished in profit wins, and fits at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await startTour(page);
    await advanceWeek(page);
    const win = last(20000);
    await editSave(page, { ...win, state: { ...win.state, crew: ['manager', 'sound', 'roadie'] } });
    await endWeek(page);
    await expect(page.getByRole('heading', { name: 'Last night. Probably.' })).toBeVisible();
    await expect(page.locator('.moment-line')).toContainText('Tour profit +£');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `25-win-${width}`);
    await page.getByRole('button', { name: 'See the week ›' }).click();
    const next = page.getByRole('button', { name: 'Next card' });
    const lastNight = page.getByText('Last night of the tour');
    await expect(page.getByRole('heading', { name: /in review$/ })).toBeVisible();
    while (!(await lastNight.isVisible()) && await next.isVisible()) await next.click();
    await expect(lastNight).toBeVisible();
    await shot(page, `25c-crew-${width}`);
    while (await next.isVisible().catch(() => false)) await next.click();
    await page.getByRole('button', { name: /^See how it ended/ }).click();
    await shot(page, `25b-score-${width}`);
    await page.getByRole('button', { name: /^Keep playing/ }).click();
    await live(page);
    await expect(page.locator('.tour-home')).toContainText('all four still in the band.');
    await shot(page, `14-finished-${width}`);
  });

  test(`the tour finished at a loss loses, and fits at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await startTour(page);
    await advanceWeek(page);
    await editSave(page, last(3000));
    await endWeek(page);
    await expect(page.locator('.clipping-head')).toContainText(/^Farewell tour comes home £[\d,]+ short$/);
    await expect(page.locator('.rm-boxes--two')).toContainText('Above £0');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `27-lost-${width}`);
  });
}
