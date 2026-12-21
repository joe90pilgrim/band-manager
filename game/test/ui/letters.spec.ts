// letters.spec.ts -- g46: the welcome letter waits unread in the inbox in week 1, and "Show me" jumps to the right place.

import { test, expect } from '@playwright/test';
import { startGame } from './helpers';

test('the welcome letter is unread in week 1; Show me opens the Studio and clears the badge', async ({ page }) => {
  await startGame(page);
  await page.getByRole('button', { name: 'Inbox: 1 waiting' }).click();
  const letter = page.locator('.letter-card');
  await expect(letter.getByRole('heading', { name: 'Derek Plumley' })).toBeVisible();
  await expect(letter.getByText('Unread')).toBeVisible();
  await page.screenshot({ path: 'test/screens/inbox-letter.png' });
  await letter.getByRole('button', { name: /^Show me/ }).nth(1).click();   // "Recording" opens the Studio tab
  await expect(page.getByRole('tab', { name: 'Studio' })).toHaveAttribute('aria-selected', 'true');
  // g50: nothing covers the feature it sent you to
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Studio', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Inbox: 0 waiting' })).toBeVisible();
  // the read letter stays in the inbox for looking things up, without the Unread tape
  await page.getByRole('button', { name: 'Inbox: 0 waiting' }).click();
  await expect(page.locator('.letter-card').getByRole('heading', { name: 'Derek Plumley' })).toBeVisible();
  await expect(page.locator('.letter-card').getByText('Unread')).toHaveCount(0);
});
