import { test, expect } from '@playwright/test';

test('credits: the main menu opens the audio credits and goes back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Credits' }).click();
  await expect(page.getByRole('heading', { name: 'Credits', level: 1 })).toBeVisible();
  await expect(page.getByText('Vocal Scat 160bpm - BillyGuiro - Jazzy by Dpath -- https://freesound.org/s/785311/ -- License: Creative Commons 0')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
});
