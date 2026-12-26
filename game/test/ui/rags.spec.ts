// rags.spec.ts -- g64: level 6 starts with nobody. Every tab says what's missing, the week review copes,
// and the band is built by advert (g65), so the level can be played to its end.

import { test, expect, type Page } from '@playwright/test';
import { advanceWeek, finishSummary } from './helpers';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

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

type Save = Record<string, any>;

/** Runs something with the game's own code, to make a save by the real rules. */
async function withRules<T>(make: (load: (path: string) => Promise<any>) => Promise<T>): Promise<T> {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  try { return await make((path) => vite.ssrLoadModule(path)); } finally { await vite.close(); }
}

/** Puts a save in the autosave slot and carries on from it. */
async function openSave(page: Page, state: Save) {
  await page.goto('/?debug=1');
  await expect(page.getByRole('button', { name: /^(New game|Levels)$/ })).toBeVisible();
  const meta = { slot: 'auto', name: state.band.name, scenarioId: state.scenarioId, week: state.week, cash: state.cash, savedAt: '2026-12-26T12:00:00.000Z' };
  await page.evaluate((file) => new Promise<void>((done, fail) => {
    const req = indexedDB.open('rock-manager', 1);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('saves', 'readwrite');
      tx.objectStore('saves').put(file, 'save:auto');
      tx.oncomplete = () => { req.result.close(); done(); };
      tx.onerror = () => fail(tx.error);
    };
  }), JSON.stringify({ format: 'rock-manager-save', schema: state.saveSchema, meta, state }));
  await page.reload();
  await page.getByRole('button', { name: /^Continue/ }).click();
}

/** g70: a save from the real rules, on a week when three people wrote in for each of two jobs. */
const sixWaiting = (): Promise<Save> => withRules(async (load) => {
  const bots = await load('/tools/bots.ts');
  const { advertsWeek, placeAdvert } = await load('/src/sim/adverts.ts');
  const level = bots.levelById('level-6');
  const { rules } = bots.envFor(level, 'normal');
  const crowd = { ...rules.adverts, places: rules.adverts.places.map((p: object) => ({ ...p, chance: 1, replies: [3, 3] })) };
  let s = bots.startingGame(2001, 'normal', level);
  for (const role of ['drums', 'keys']) s = placeAdvert(s, { role, placeId: crowd.places[0].id }, crowd).state;   // keys: the longest job name
  return { ...advertsWeek(s, crowd, rules.band).state, week: s.week + 1 };
});

for (const width of [375, 430]) {
  test(`the inbox copes with six applicants, three each for two jobs (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const state = await sixWaiting();
    await openSave(page, state);
    await page.getByRole('button', { name: /^Inbox/ }).click();

    const box = inbox(page);
    const card = box.locator('.applicant');
    const next = box.getByRole('button', { name: 'Next card' }).last();
    while (!(await card.isVisible())) await next.click();
    const waiting = async () => Number((await box.getByRole('heading', { name: /^Inbox/ }).innerText()).match(/\d+/)![0]);
    const before = await waiting();
    expect(before).toBeGreaterThanOrEqual(6);
    for (const [who, n] of [['Drummer', 1], ['Drummer', 2], ['Drummer', 3], ['Keyboard player', 1], ['Keyboard player', 2], ['Keyboard player', 3]] as const) {
      await expect(card.locator('.applicant-pile')).toHaveText(AD.applicant.pile.replace('{job}', who).replace('{n}', n).replace('{total}', 3));
      expect(await box.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await box.locator('button').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent))).toEqual([]);
      await shot(page, `07c-pile-${who === 'Drummer' ? 'drums' : 'keys'}-${n}-${width}`);
      if (await next.isEnabled()) await next.click();
    }

    // back to the best drummer: taking them on sends the other two away, and the best keyboard player comes up
    const last = await box.locator('.applicant h3').innerText();
    while (!(await card.locator('.applicant-pile').innerText()).match(/^drummer · 1 /i)) await box.getByRole('button', { name: 'Previous card' }).click();
    await card.getByRole('radio', { name: new RegExp(`^${AD.applicant.takeOn}`) }).click();
    await expect(page.getByText(/The other two have been told no/)).toBeVisible();
    await shot(page, `07d-taken-on-${width}`);
    await expect(card.locator('.applicant-pile')).toHaveText(/^Keyboard player · 1 of 3$/);
    expect(await waiting()).toBe(before - 3);
    // turning one down leaves the other two
    await card.getByRole('radio', { name: new RegExp(`^${AD.applicant.turnDown}`) }).click();
    await expect(card.locator('.applicant-pile')).toHaveText(/^Keyboard player · 1 of 2$/);
    expect(await waiting()).toBe(before - 4);
    expect(await card.locator('h3').innerText()).not.toBe(last);
  });
}

/** g72: saves around the tour, all by the real rules: a band of four that could go, one of two, one with no time, one home after a leg, and the two weeks of the next. */
const tourSaves = (): Promise<Record<'before' | 'two' | 'late' | 'home' | 'away' | 'road', Save>> => withRules(async (load) => {
  const bots = await load('/tools/bots.ts');
  const { advertsWeek, openApplicants, placeAdvert, takeOn } = await load('/src/sim/adverts.ts');
  const { advanceWeek: endWeek } = await load('/src/sim/advanceWeek.ts');
  const { bookLeg } = await load('/src/sim/tour.ts');
  const { startOriginal } = await load('/src/sim/studio.ts');
  const level = bots.levelById('level-6');
  const { rules } = bots.envFor(level, 'normal');
  const ctx = bots.weekContextFor('normal', level);
  const sore = { ...ctx, rules: { ...ctx.rules, tour: { ...rules.tour, back: { ...rules.tour.back, chance: 1 } } } };   // a back that's due to go, goes
  const crowd = { ...rules.adverts, places: rules.adverts.places.map((p: object) => ({ ...p, chance: 1, replies: [2, 2] })) };
  const free = (s: Save) => ({ ...s, actionsLeft: { ...s.actionsLeft, band: 2, gigs: 2 } });
  let s: Save = { ...bots.startingGame(2001, 'normal', level), cash: 12400 };
  for (const role of ['vocals', 'guitar', 'bass', 'drums']) s = placeAdvert(free(s), { role, placeId: crowd.places[1].id }, crowd).state;
  s = { ...advertsWeek(s, crowd, rules.band).state, week: 2 };
  for (const role of ['vocals', 'guitar', 'bass', 'drums']) s = takeOn(s, { applicantId: openApplicants(s).find((a: Save) => a.member.role === role).member.id }, rules.band).state;
  const end = (x: Save, c = ctx): Save => ({ ...endWeek({ ...x, letters: [], decisions: [] }, c).state, decisions: [], letters: [] });
  s = startOriginal(s).state;
  while (s.songs.length === 0) s = end(s);
  s = free({ ...s, week: 9, letters: [], decisions: [], band: { ...s.band, hype: 34, members: s.band.members.map((m: Save, i: number) => ({ ...m, skill: 44 + 3 * i, stamina: 62 - 9 * i, mood: 60 })) } });
  const leg = (x: Save): Save => {
    const r = bookLeg(free(x), { start: x.week + 1, room: 'club', pace: 2 }, { tour: rules.tour, gigs: rules.gigs });
    if (r.error) throw new Error(`leg refused: ${r.error}`);
    return r.state;
  };
  const members = (x: Save, stamina: (i: number) => number) => ({ ...x, band: { ...x.band, members: x.band.members.map((m: Save, i: number) => ({ ...m, stamina: stamina(i) })) } });
  const home = free(members(end(end(end(leg(s)))), () => 70));
  // away in Europe, with two people answering an advert for keys; and a week later, with the drummer's back out
  const first = placeAdvert(free(leg(home)), { role: 'keys', placeId: crowd.places[1].id }, crowd).state;
  const posted = end(first);
  const away = { ...posted, adverts: advertsWeek(first, crowd, rules.band).state.adverts };
  const road = end(members({ ...away, adverts: undefined }, (i) => (i === 3 ? 12 : 60)), sore);
  return { before: s, two: { ...s, band: { ...s.band, members: s.band.members.slice(0, 2) } }, late: { ...home, week: 30 }, home, away, road };
});

const TOUR = read('en.json').tour;
const OWN = TOUR.stopAnywhere;
const LEGS = Object.values(read('scenarios/rags.en.json').tour.legs) as { name: string }[];

for (const width of [375, 430]) {
  test(`the world tour, a leg at a time (${width}px)`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 844 });
    const saves = await tourSaves();
    const main = page.locator('main');
    /** the whole tab, however long: it scrolls inside the page, so a tall window shows all of it */
    const look = async (name: string) => {
      await fits(page);
      expect(await main.innerText()).not.toMatch(/farewell|must end above|to come|legs? left/i);
      if (!SHOTS) return;
      await page.setViewportSize({ width, height: 1500 });
      await page.waitForTimeout(400);
      await shot(page, `g72-${name}-${width}`);
      await page.setViewportSize({ width, height: 844 });
    };
    const live = async (state: Save) => { await openSave(page, state); await page.getByRole('tab', { name: 'Live' }).click(); };
    const bookButton = (i: number) => main.getByRole('button', { name: TOUR.bookLeg.replace('{leg}', LEGS[i].name), exact: true });

    // too few of them, and too late: the section says why it's shut, and there's nothing to book
    await live(saves.two);
    await expect(main.getByRole('heading', { name: OWN.few.title.replace('{word}', 'three') })).toBeVisible();
    await expect(bookButton(0)).toHaveCount(0);
    await look('two');
    await live(saves.late);
    await expect(main.getByRole('heading', { name: OWN.late.title })).toBeVisible();
    await expect(bookButton(1)).toHaveCount(0);
    await look('late');

    // home after a leg: the next one, and the last week it could go
    await live(saves.home);
    await expect(main.getByText(OWN.between.text)).toBeVisible();
    await expect(main.locator('.leg--done')).toHaveCount(1);
    await expect(main.locator('.leg--next')).toContainText(`week ${LAST_WEEK - 1}`);
    await expect(bookButton(1)).toBeVisible();
    await look('home');

    // before the first: book it
    await live(saves.before);
    await expect(main.getByRole('heading', { name: OWN.title })).toBeVisible();
    await expect(main.locator('.rm-box').filter({ hasText: OWN.boxes.setOffBy })).toContainText(`Wk ${LAST_WEEK - 1}`);
    await look('before');
    await bookButton(0).click();
    await look('book');
    await page.getByRole('radio', { name: /^Arenas/ }).click();
    await page.getByRole('button', { name: '2 shows a week' }).click();
    await look('book-warnings');
    await page.getByRole('radio', { name: /^Clubs/ }).click();
    await page.getByRole('button', { name: new RegExp(`^Book ${LEGS[0].name} · £`) }).click();
    await expect(main.locator('.leg--next')).toContainText(TOUR.states.booked);
    await look('booked');

    // away: everything that's shut, a show that could be pulled, and an applicant who joins when they're home
    await live(saves.away);
    await expect(main.getByRole('heading', { name: OWN.legOf.replace('{leg}', LEGS[1].name).replace('{n}', '2') })).toBeVisible();
    await look('away');
    await main.getByRole('button', { name: /^Pull the/ }).first().click();
    await shot(page, `g72-pull-${width}`);
    await page.getByRole('button', { name: TOUR.pull.keep }).click();
    await page.getByRole('tab', { name: 'Studio' }).click();
    await expect(main.getByRole('heading', { name: TOUR.studio.shut })).toBeVisible();
    await look('studio');
    await page.getByRole('button', { name: /^Inbox/ }).click();
    const card = inbox(page).locator('.applicant');
    const back = saves.away.tour.legs[1].start + saves.away.tour.legs[1].weeks;
    await expect(card).toContainText(`in week ${back}`);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `g72-applicant-${width}`);
    await card.getByRole('radio', { name: new RegExp(`^${AD.applicant.takeOn}`) }).click();
    const close = page.getByRole('button', { name: 'Close' });
    if (await close.isVisible().catch(() => false)) await close.click();
    await page.getByRole('tab', { name: 'Band' }).click();
    await expect(main.locator('.member-card')).toHaveCount(4);
    await expect(main.locator('.place')).toHaveCount(1);
    await expect(main.locator('.place')).toContainText(`in week ${back}`);
    await expect(main.locator('.place').getByRole('button')).toHaveCount(0);
    await expect(main.getByText(OWN.off.text.replace('{week}', String(back))).first()).toBeVisible();
    await look('band-joining');

    // the drummer's back is out; then the leg ends, and the money's in the review
    await live(saves.road);
    await expect(main.getByText(/^Without .*: no drums$/)).toHaveCount(2);
    await look('road');
    await page.getByRole('tab', { name: 'Band' }).click();
    await expect(main.locator('.rm-card--away')).toContainText('misses the rest of this leg');
    await look('band-out');
    await page.getByRole('button', { name: 'End week' }).click();
    const sure = page.getByRole('button', { name: 'End it anyway' });
    if (await sure.isVisible().catch(() => false)) await sure.click();
    const money = page.locator('[data-card="tour"]');
    await expect(money).toContainText(OWN.noTarget);
    await expect(money).not.toContainText(/must end/i);
    await page.setViewportSize({ width, height: 1100 });
    await shot(page, `g72-review-${width}`);
    await page.setViewportSize({ width, height: 844 });
    await finishSummary(page);
    await page.getByRole('tab', { name: 'Live' }).click();
    await expect(bookButton(2)).toBeVisible();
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
