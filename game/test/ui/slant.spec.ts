// slant.spec.ts -- g50: anything that runs below the fold when a screen first loads is not slanted.
// At 375 x 667, no element with a rotate transform may reach below the window on first load.

import { test, expect, type Page } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

test.use({ viewport: { width: 375, height: 667 } });

async function slantedBelowFold(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const t = getComputedStyle(el).transform;
      if (t === 'none') continue;
      const m = t.match(/matrix\(([^)]+)\)/);
      if (!m) continue;
      const [a, b] = m[1].split(',').map(Number);
      if (Math.abs(b) < 0.0005 && Math.abs(a - 1) < 0.0005) continue;   // no rotation (a pure scale or move)
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 60) continue;   // stamps, tags, chips and one-line labels may keep their tilt
      if (r.bottom > window.innerHeight + 0.5) out.push(`${el.className || el.tagName} bottom ${Math.round(r.bottom)}`);
    }
    return out;
  });
}

test('title screen: nothing slanted runs below the fold', async ({ page }) => {
  await page.goto('/?seed=2001');
  await expect(page.getByRole('heading', { name: 'Charts and Chumps', level: 1 })).toBeVisible();
  await page.waitForTimeout(1200);
  expect(await slantedBelowFold(page)).toEqual([]);
});

test('inbox letter: nothing slanted runs below the fold', async ({ page }) => {
  await startGame(page);
  await page.getByRole('button', { name: 'Inbox: 1 waiting' }).click();
  await expect(page.locator('.letter-card').getByRole('heading', { name: 'Derek Plumley' })).toBeVisible();
  await page.waitForTimeout(600);
  expect(await slantedBelowFold(page)).toEqual([]);
});

test('week review: nothing slanted runs below the fold, on every card', async ({ page }) => {
  await startGame(page);
  await page.getByRole('button', { name: 'End week' }).click();
  const anyway = page.getByRole('button', { name: 'End it anyway' });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
  await expect(page.getByRole('heading', { name: /in review$/ })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next card' });
  for (let n = 0; n < 12; n++) {
    await page.waitForTimeout(500);
    expect(await slantedBelowFold(page), `card ${n + 1}`).toEqual([]);
    if (!(await next.isVisible().catch(() => false))) break;
    await next.click();
  }
});

/** Changes the saved game in the browser's storage: fn's patch is merged into the state. */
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
            if (file.state) Object.assign(file.state, p);
            store.put(JSON.stringify(file), k);
          };
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }), patch);
}

async function endWeekFromContinue(page: Page) {
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'End week' }).click();
  const anyway = page.getByRole('button', { name: 'End it anyway' });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
}

test('win moment: nothing slanted runs below the fold', async ({ page }) => {
  await startGame(page);
  await advanceWeek(page);
  await patchSaves(page, { releases: [{
    id: 'rel-test', recordingIds: [], type: 'single', title: 'Shed Life', labelId: 'self', coverAppeal: 50, releaseWeek: 1,
    totalSales: 4000, weeklySales: 0, peakChartPos: 6, currentChartPos: null, hype: 40, lastWeek: 1, royaltyRate: 1, salesByWeek: [4000],
  }] });
  await endWeekFromContinue(page);
  await expect(page.getByRole('alert').getByRole('heading', { name: 'Garage band cracks the Top 20' })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await slantedBelowFold(page)).toEqual([]);
});

test('loss moment: nothing slanted runs below the fold', async ({ page }) => {
  await startGame(page);
  await advanceWeek(page);
  await patchSaves(page, { cash: 5 });
  await endWeekFromContinue(page);
  await expect(page.locator('.clipping')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await slantedBelowFold(page)).toEqual([]);
});

test('unlock card: nothing slanted runs below the fold', async ({ page }) => {
  await page.goto('/?seed=2001&debug=1&intro=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: /^Play (?!First Steps)/ }).first().click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(800);
  expect(await slantedBelowFold(page)).toEqual([]);
});
