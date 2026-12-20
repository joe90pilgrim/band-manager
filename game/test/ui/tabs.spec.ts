import { test, expect } from '@playwright/test';
import { startGame } from './helpers';

// g25: First Steps shows the same four tabs as before (Live is the old Gigs); Press stays hidden.
test('First Steps shows four tabs, Press is hidden, and no something-new card appears', async ({ page }) => {
  await startGame(page);
  await expect(page.getByRole('tab')).toHaveText(['Band', 'Studio', 'Release', 'Live']);
  await expect(page.getByRole('tab', { name: 'Press' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Live has one section, so no jump row and a header that doesn't fold
  await page.getByRole('tab', { name: 'Live' }).click();
  await expect(page.getByRole('heading', { name: 'Gigs', level: 2, exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0);
  await expect(page.locator('article.venue-card').first()).toBeVisible();
});
