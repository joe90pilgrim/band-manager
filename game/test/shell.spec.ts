import { test, expect } from '@playwright/test';
import { startGame } from './ui/helpers';

test('shell: 4 tabs, switching, no errors, no horizontal scroll', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await startGame(page);
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(4);

  for (const name of ['Studio', 'Release', 'Gigs', 'Band']) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  }

  for (const t of await tabs.all()) {
    const box = (await t.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  const btn = (await page.getByRole('button', { name: 'Open objectives' }).boundingBox())!;
  expect(btn.height).toBeGreaterThanOrEqual(44);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.screenshot({ path: 'test/screens/shell.png' });
  // Ignore failures to load Google Fonts when offline
  expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)/.test(e) && !/ERR_/.test(e))).toEqual([]);
});
