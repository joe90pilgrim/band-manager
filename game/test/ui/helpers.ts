import { expect, type Page } from '@playwright/test';

/** From a cold page to the first week: New game, then Start the band. A fixed seed keeps a run repeatable. */
export async function startGame(page: Page, seed = 2001): Promise<void> {
  await page.goto(`/?seed=${seed}`);
  await page.getByRole('button', { name: /^(New game|Levels)$/ }).click();
  await page.getByRole('button', { name: 'Play First Steps' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

/** Advance Week: confirm if asked, then read through every summary card. */
export async function advanceWeek(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'End week' }).click();
  const anyway = page.getByRole('button', { name: 'End it anyway' });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
  await finishSummary(page);
}

export async function finishSummary(page: Page): Promise<void> {
  const next = page.getByRole('button', { name: 'Next card' });
  // g48: the week that decides the level opens with the win or loss moment first
  const review = page.getByRole('heading', { name: /in review$/ });
  const moment = page.getByRole('button', { name: 'See the week ›' });
  await expect(review.or(moment)).toBeVisible();
  if (await moment.isVisible()) await moment.click();
  await expect(review).toBeVisible();
  while (await next.isVisible().catch(() => false)) await next.click();
  await page.getByRole('button', { name: /^(On to week|See how it ended)/ }).click();
}
