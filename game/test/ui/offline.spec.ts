import { test, expect, type Page } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

/** Week 1 on seed 2001: buy the first catalogue song, book the Indie Basement and play the preview. */
async function playWeekAndPreview(page: Page): Promise<void> {
  await startGame(page);
  await advanceWeek(page);
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();

  await page.getByRole('tab', { name: 'Studio' }).click();
  await page.getByRole('button', { name: 'Song catalogue' }).click();
  const catalogue = page.getByRole('dialog', { name: 'Song catalogue' });
  await catalogue.getByRole('button', { name: /^Buy / }).first().click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('radio', { name: /^Indie Basement/ }).check();
  await page.getByRole('button', { name: /^Book Indie Basement/ }).click();
  await page.getByRole('button', { name: 'Play preview' }).click();
  await expect(page.locator('.audio-line')).toHaveAttribute('data-audio-status', 'playing', { timeout: 5000 });
}

// g12: load once, go offline, reload, play a week, play a preview.
test('offline: the game loads, plays a week and previews a song with no network', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // wait until the worker controls the page (it claims on activate)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => (await (await caches.open((await caches.keys()).find((k) => k.startsWith('rm-shell-'))!)).keys()).length);
  expect(cached).toBeGreaterThan(3);

  // Online: play the same week and preview once, so the worker saves the song's audio banks as they load
  await playWeekAndPreview(page);
  const bankFiles = await page.evaluate(async () => (await (await caches.open('rm-banks')).keys()).map((k) => new URL(k.url).pathname));
  expect(bankFiles.some((p) => /^\/bank\/rm-[a-z0-9-]+-\d+\/.+/.test(p))).toBe(true);

  // Offline: the whole run again, with the preview played from the saved banks
  await context.setOffline(true);
  await page.goto('/?seed=2001');
  await expect(page.getByRole('button', { name: /^(New game|Levels)$/ })).toBeVisible();
  await playWeekAndPreview(page);
  await expect(page.locator('.audio-line .chip.demo')).toHaveCount(0);
});
