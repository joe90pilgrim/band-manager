import { test, expect, type Page } from '@playwright/test';

// g49: every screen fits the phone. The page never scrolls, the bottom bar sits fully inside the window,
// and the status bar stays at the top. Run at three real phone sizes.

const SIZES = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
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
