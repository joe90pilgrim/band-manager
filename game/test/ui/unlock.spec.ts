// unlock.spec.ts -- g50: Show me on a "something new" card shows you the thing, with no other card on top of it.

import { test, expect, type Page } from '@playwright/test';

/** Debug mode with the intro cards on opens every level: start level 2, which brings in two new features. */
async function startTwoFeatureLevel(page: Page) {
  await page.goto('/?seed=2001&debug=1&intro=1');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: /^Play (?!First Steps)/ }).first().click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start the band' }).click();
  await expect(page.getByRole('button', { name: 'End week' })).toBeVisible();
}

test('Show me on card 1 lands on the feature with no card on top; card 2 waits for a tab change', async ({ page }) => {
  await startTwoFeatureLevel(page);
  const card = page.getByRole('dialog');
  await expect(card).toBeVisible();
  await expect(card.getByText('1 of 2 new things this level')).toBeVisible();
  await card.getByRole('button', { name: /^Show me/ }).click();
  await expect(page.getByRole('tab', { name: 'Press' })).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(400);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // moving to a different tab brings the next card, and the counter still reads 2 of 2
  await page.getByRole('tab', { name: 'Studio' }).click();
  await expect(card).toBeVisible();
  await expect(card.getByText('2 of 2 new things this level')).toBeVisible();
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Got it still just closes the card and shows the next one straight away', async ({ page }) => {
  await startTwoFeatureLevel(page);
  const card = page.getByRole('dialog');
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card.getByText('2 of 2 new things this level')).toBeVisible();
});
