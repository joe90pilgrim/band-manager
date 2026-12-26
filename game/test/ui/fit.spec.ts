import { test, expect, type Page } from '@playwright/test';

// g49: every screen fits the phone. The page never scrolls, the bottom bar sits fully inside the window,
// and the status bar stays at the top. Run at four real phone sizes.

const SIZES = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 412, height: 780 },
  { width: 412, height: 914 },
];

/** The document doesn't scroll, and the bottom bar (action bar or tab bar), if there is one, is fully in the window. */
async function fits(page: Page, what: string) {
  const r = await page.evaluate(() => {
    const bar = document.querySelector('.rm-actionbar, .tab-bar') as HTMLElement | null;
    const b = bar?.getBoundingClientRect();
    const status = document.querySelector('header.status-bar') as HTMLElement | null;
    return {
      scrollH: document.documentElement.scrollHeight, bodyH: document.body.scrollHeight, winH: window.innerHeight,
      scrollW: document.documentElement.scrollWidth, winW: window.innerWidth,
      bar: b ? { top: b.top, bottom: b.bottom } : null,
      statusTop: status ? status.getBoundingClientRect().top : null,
    };
  });
  expect(r.scrollH, `${what}: document height`).toBeLessThanOrEqual(r.winH);
  expect(r.bodyH, `${what}: body height`).toBeLessThanOrEqual(r.winH);
  expect(r.scrollW, `${what}: document width`).toBeLessThanOrEqual(r.winW);
  if (r.bar) {
    expect(r.bar.top, `${what}: bar top`).toBeGreaterThanOrEqual(0);
    expect(r.bar.bottom, `${what}: bar bottom`).toBeLessThanOrEqual(r.winH + 0.5);
  }
  if (r.statusTop !== null) expect(r.statusTop, `${what}: status bar`).toBeCloseTo(0, 0);
}

async function inWindow(page: Page, name: string) {
  const box = (await page.getByRole('button', { name }).boundingBox())!;
  const win = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(win.height);
}

for (const size of SIZES) {
  test(`fit: every screen at ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/?seed=2001');
    await expect(page.getByRole('heading', { name: 'Charts and Chumps', level: 1 })).toBeVisible();
    await fits(page, 'title');
    await inWindow(page, 'Credits');

    await page.getByRole('button', { name: 'New game' }).click();
    await expect(page.getByRole('heading', { name: 'Pick a level' })).toBeVisible();
    await fits(page, 'level select');

    await page.getByRole('button', { name: 'Play First Steps' }).click();
    await expect(page.getByRole('radio', { name: /Normal/ })).toBeVisible();
    await fits(page, 'new band');
    await inWindow(page, 'Next');
    const heights = await page.getByRole('radio').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(heights).toHaveLength(3);
    expect(new Set(heights).size, `difficulty card heights ${heights}`).toBe(1);
    await page.getByRole('button', { name: 'Next' }).click();

    await expect(page.getByText('Derek Plumley', { exact: false }).first()).toBeVisible();
    await fits(page, 'briefing');
    await page.getByRole('button', { name: 'Start the band' }).click();
    await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();

    for (const tab of ['Band', 'Studio', 'Release', 'Live']) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.getByRole('heading', { name: tab, level: 1 })).toBeVisible();
      await fits(page, `tab ${tab}`);
    }
    // the brief strip's progress never splits across lines
    const partLines = await page.locator('.brief-part').evaluateAll((els) => els.map((e) => e.getClientRects().length));
    for (const n of partLines) expect(n).toBe(1);

    // a week review
    await page.getByRole('button', { name: 'End week' }).click();
    const anyway = page.getByRole('button', { name: 'End it anyway' });
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
    await expect(page.getByRole('heading', { name: /in review$/ })).toBeVisible();
    await fits(page, 'week review');
    const next = page.getByRole('button', { name: 'Next card' });
    while (await next.isVisible().catch(() => false)) await next.click();
    await fits(page, 'week review, last card');
    await page.getByRole('button', { name: /^On to week/ }).click();
    await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();

    // saves: the title now has Continue and Load a game (the tallest title)
    await page.goto('/?seed=2001');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
    await fits(page, 'title with Continue');
    await inWindow(page, 'Credits');
    await page.getByRole('button', { name: 'Load a game' }).click();
    await expect(page.getByRole('heading', { name: 'Load a game' })).toBeVisible();
    await fits(page, 'saves');
    await page.getByRole('button', { name: 'Back' }).click();

    // the ending: leave the band skint and end the week
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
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
              if (file.state) file.state.cash = 5;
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
    await page.getByRole('button', { name: 'End week' }).click();
    const again = page.getByRole('button', { name: 'End it anyway' });
    if (await again.isVisible().catch(() => false)) await again.click();
    const moment = page.getByRole('button', { name: 'See the week ›' });
    await expect(page.getByRole('heading', { name: /in review$/ }).or(moment)).toBeVisible();
    if (await moment.isVisible()) {
      await fits(page, 'loss moment');
      await moment.click();
    }
    while (await next.isVisible().catch(() => false)) await next.click();
    await page.getByRole('button', { name: /^(On to week|See how it ended)/ }).click();
    await expect(page.getByRole('heading', { name: 'Your score', level: 1 })).toBeVisible();
    await fits(page, 'ending');
  });
}

// g69: without viewport-fit=cover the phone keeps the page above its own buttons; don't let it creep back in
test('viewport meta: the page does not ask to draw behind the phone buttons', async ({ page }) => {
  await page.goto('/?seed=2001');
  const content = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(content).not.toContain('viewport-fit=cover');
});

// g69: the difficulty cards have room round their words, and all three show above the action bar
for (const size of SIZES) {
  test(`difficulty cards at ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/?seed=2001');
    await page.getByRole('button', { name: 'New game' }).click();
    await page.getByRole('button', { name: 'Play First Steps' }).click();
    await expect(page.getByRole('radio', { name: /Normal/ })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(() => {
      const barTop = document.querySelector('.rm-actionbar')!.getBoundingClientRect().top;
      const screen = document.querySelector('.screen')!;
      const cards = Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]')).map((card) => {
        const box = card.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(card);
        const rects = Array.from(range.getClientRects());
        return {
          gap: Math.min(...rects.flatMap((t) => [t.left - box.left, box.right - t.right, t.top - box.top, box.bottom - t.bottom])),
          textTop: Math.round(rects[0].top - box.top),
          height: Math.round(box.height),
          bottom: box.bottom,
        };
      });
      return { barTop, cards, scroll: screen.scrollHeight - screen.clientHeight };
    });
    expect(r.cards).toHaveLength(3);
    for (const c of r.cards) expect(c.gap, 'text to card edge').toBeGreaterThanOrEqual(16);
    expect(new Set(r.cards.map((c) => c.height)).size, 'same height').toBe(1);
    expect(new Set(r.cards.map((c) => c.textTop)).size, 'text starts in the same place').toBe(1);
    console.log(`difficulty ${size.width}x${size.height}: card ${r.cards[0].height}px, last bottom ${Math.round(r.cards[2].bottom)}, bar top ${Math.round(r.barTop)}, scroll ${r.scroll}`);
    for (const c of r.cards) expect(c.bottom, 'above the action bar').toBeLessThanOrEqual(r.barTop);
  });
}

// g69: every level's briefing fits one screen; only the letter scrolls, and all of it can be read
const BRIEFING_SIZES = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 412, height: 780 },
  { width: 412, height: 914 },
];

for (const size of BRIEFING_SIZES) {
  test(`briefings: all six levels at ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    for (let level = 0; level < 6; level++) {
      await page.goto('/?seed=2001&debug=1');
      await page.getByRole('button', { name: /^(New game|Levels)$/ }).click();
      await expect(page.getByRole('button', { name: /^Play / })).toHaveCount(6);
      await page.getByRole('button', { name: /^Play / }).nth(level).click();
      await page.getByRole('button', { name: 'Next' }).click();
      const letter = page.getByRole('region', { name: 'The letter' });
      await expect(letter).toHaveAttribute('tabindex', '0');
      await page.evaluate(() => document.fonts.ready);
      const what = await page.getByRole('heading', { level: 1 }).innerText();

      const screen = await page.locator('.screen').evaluate((e) => e.scrollHeight - e.clientHeight);
      expect(screen, `${what}: .screen scrolls`).toBeLessThanOrEqual(0);
      const barTop = (await page.locator('.rm-actionbar').boundingBox())!.y;
      const goals = (await page.locator('.goal-list').boundingBox())!;
      expect(goals.y, `${what}: goals top`).toBeGreaterThanOrEqual(0);
      expect(goals.y + goals.height, `${what}: goals bottom`).toBeLessThanOrEqual(barTop);
      await inWindow(page, 'Back');
      await inWindow(page, 'Start the band');

      const hidden = await letter.evaluate((e) => e.scrollHeight - e.clientHeight);
      const fade = page.locator('.letter-scroll');
      await expect(fade, `${what}: fade at the start`).toHaveAttribute('data-more', String(hidden > 1));
      if (hidden <= 1) {
        // a short letter gets a box its own size
        const spare = await page.locator('.briefing .letter').evaluate((e) => e.getBoundingClientRect().bottom - e.querySelector('.rm-read')!.getBoundingClientRect().bottom);
        expect(spare, `${what}: empty space under a short letter`).toBeLessThanOrEqual(24);
      }
      console.log(`briefing ${size.width}x${size.height} ${what.replace(/\s+/g, ' ')}: letter hides ${hidden}px`);

      // the keyboard reaches the end, the "From" line stays put and the fade goes
      const fromY = (await page.locator('.letter-from').boundingBox())!.y;
      await letter.focus();
      await page.keyboard.press('End');
      await expect.poll(() => letter.evaluate((e) => e.scrollHeight - e.clientHeight - e.scrollTop), { message: `${what}: reaches the end` }).toBeLessThanOrEqual(1);
      await expect(fade).toHaveAttribute('data-more', 'false');
      expect((await page.locator('.letter-from').boundingBox())!.y, `${what}: From line moved`).toBeCloseTo(fromY, 0);
      const lastLineSeen = await letter.evaluate((e) => {
        const range = document.createRange();
        range.selectNodeContents(e.querySelector('.rm-read')!);
        const rects = Array.from(range.getClientRects());
        const last = rects[rects.length - 1];
        const box = e.getBoundingClientRect();
        return last.top >= box.top && last.bottom <= box.bottom + 0.5;
      });
      expect(lastLineSeen, `${what}: last line visible`).toBe(true);
    }
  });
}
