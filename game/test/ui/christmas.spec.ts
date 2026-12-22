// christmas.spec.ts -- g52: level 4 can be chosen in debug mode, shows the date in the status bar, and lists seasonal venues with their opening dates.

import { test, expect, type Page } from '@playwright/test';
import { advanceWeek } from './helpers';

async function startChristmas(page: Page) {
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Play Christmas Number One' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

test('the level select lists six levels, and level 4 is playable in debug mode', async ({ page }) => {
  await page.goto('/?seed=2001&debug=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByText('Six jobs, each worse than the last.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play Christmas Number One' })).toBeVisible();
  await expect(page.getByText('Final World Tour')).toBeVisible();
  await expect(page.getByText('Rags to Riches')).toBeVisible();
});

test('the status bar shows the date, with no year and no "/20", and it fits at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await startChristmas(page);
  const bar = page.locator('header.status-bar');
  await expect(bar).toContainText('Wk 1');
  await expect(bar).toContainText('10 Aug');
  await expect(bar).not.toContainText('/20');
  await expect(bar).not.toContainText('2026');
  const r = await bar.evaluate((el) => ({ over: el.scrollWidth - el.clientWidth, w: document.documentElement.scrollWidth, win: window.innerWidth }));
  expect(r.over).toBeLessThanOrEqual(0);
  expect(r.w).toBeLessThanOrEqual(r.win);
  const end = (await page.getByRole('button', { name: 'End week' }).boundingBox())!;
  expect(end.x + end.width).toBeLessThanOrEqual(375);
  await expect(page.getByRole('button', { name: 'End week' })).toHaveText('End week');
  // the widest the bar gets: a two-digit date in a long month, and six-figure cash
  const widest = await bar.evaluate((el) => {
    const values = el.querySelectorAll('.stat-value');
    values[0].textContent = '30 Nov';
    values[1].textContent = '£100,000';
    return { over: el.scrollWidth - el.clientWidth, w: document.documentElement.scrollWidth };
  });
  expect(widest.over).toBeLessThanOrEqual(0);
  expect(widest.w).toBeLessThanOrEqual(375);
  await advanceWeek(page);
  await expect(bar).toContainText('Wk 2');
  await expect(bar).toContainText('17 Aug');
});

test('the Live tab lists seasonal venues with when they open, and they can\'t be booked yet', async ({ page }) => {
  await startChristmas(page);
  await page.getByRole('tab', { name: 'Live' }).click();
  const bonfire = page.getByRole('article', { name: 'Bonfire Night in the Park' });
  await expect(bonfire).toBeVisible();
  await expect(bonfire).toContainText('Opens 2 Nov');
  await expect(bonfire.getByRole('button', { name: /^Book/ })).toBeDisabled();
  const open = page.getByRole('article', { name: 'Teatime Telly Studio' });
  await expect(open).not.toContainText('Opens');
});

test('the earlier levels show the week, not a date', async ({ page }) => {
  await page.goto('/?seed=2001');
  await page.getByRole('button', { name: /^(New game|Levels)$/ }).click();
  await page.getByRole('button', { name: 'Play First Steps' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  const bar = page.locator('header.status-bar');
  await expect(bar).toContainText('1/24');
  await expect(bar).not.toContainText('Aug');
});
