import { test, expect } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

// g12: load once, go offline, reload, play a week, play a preview.
test('offline: the game loads, plays a week and previews a song with no network', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // wait until the worker controls the page (it claims on activate)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => (await (await caches.open((await caches.keys()).find((k) => k.startsWith('rm-shell-'))!)).keys()).length);
  expect(cached).toBeGreaterThan(3);

  // Warm the synth chunk the Studio preview needs, while still online
  await startGame(page);
  await page.getByRole('tab', { name: 'Studio' }).click();

  await context.setOffline(true);
  await page.goto('/?seed=2001');
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();

  await startGame(page);
  await advanceWeek(page);
  await expect(page.getByRole('button', { name: 'Advance week' })).toBeVisible();

  // A song preview, from the saved files
  await page.getByRole('tab', { name: 'Studio' }).click();
  await page.getByRole('button', { name: 'Song catalogue' }).click();
  const catalogue = page.getByRole('dialog', { name: 'Song catalogue' });
  await catalogue.getByRole('button', { name: /^Buy / }).first().click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('radio', { name: /^Indie Basement/ }).check();
  await page.getByRole('button', { name: /^Book Indie Basement/ }).click();
  await page.getByRole('button', { name: 'Play preview' }).click();
  await expect(page.locator('.audio-line')).toHaveAttribute('data-audio-status', 'playing', { timeout: 5000 });
});
