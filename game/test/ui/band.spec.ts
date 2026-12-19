import { test, expect } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

// g05: hire, gift and fire on a 390 px screen.
test('band: hire, gift and fire', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await startGame(page);
  await expect(page.getByRole('heading', { name: 'Band', level: 1 })).toBeVisible();
  const cards = page.locator('.lineup article.member-card');
  await expect(cards).toHaveCount(3);
  // g17: every starting member has a quote on their card
  await expect(page.locator('.lineup .member-quote')).toHaveCount(3);

  // Hire: open the market and take the first person we are allowed to
  await page.getByRole('button', { name: 'Hire market' }).click();
  const market = page.getByRole('dialog', { name: 'Hire market' });
  await expect(market).toBeVisible();
  await expect(market.locator('article.member-card')).toHaveCount(6);
  const hire = market.getByRole('button', { name: /^Hire / }).and(page.locator(':enabled')).first();
  const hireLabel = (await hire.getAttribute('aria-label'))!;
  const newName = hireLabel.replace(/^Hire /, '');
  await hire.click();
  await expect(market.getByRole('status')).toContainText('has joined the band');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(cards).toHaveCount(4);
  const newcomer = page.getByRole('article', { name: newName });
  await expect(newcomer).toBeVisible();

  // Gift: the cheapest one, from the member's sheet
  await page.getByRole('button', { name: `Manage ${newName}` }).click();
  const sheet = page.getByRole('dialog', { name: newName });
  // g17: the sheet tells you who they are
  await expect(sheet.locator('.member-bio p')).toHaveCount(2);
  await expect(sheet.locator('.member-bio')).toContainText('Quirk:');
  await page.screenshot({ path: 'test/screens/band-member.png' });
  await sheet.getByRole('button', { name: /^Send a gift/ }).click();
  const gifts = page.getByRole('dialog', { name: `Gift for ${newName}` });
  await gifts.getByRole('button', { name: 'Give Cat Calendar' }).click();
  await expect(page.getByRole('dialog', { name: newName }).getByRole('status')).toContainText(newName);
  await expect(page.getByText('Band actions left').locator('xpath=..').locator('strong')).toHaveText('1');

  // Fire: confirm, and we are back to three
  await page.getByRole('dialog', { name: newName }).getByRole('button', { name: /^Fire/ }).click();
  await page.getByRole('button', { name: 'Yes, fire them' }).click();
  await expect(cards).toHaveCount(3);
  await expect(page.getByRole('status')).toContainText('has been let go');

  // The band can't go below three
  await cards.first().getByRole('button', { name: /^Manage / }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Fire/ })).toBeDisabled();
  await page.keyboard.press('Escape');

  // 390 px: no sideways scroll, and every button is a decent tap target
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const b of await page.locator('.lineup').getByRole('button').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: 'test/screens/band.png' });

  expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)/.test(e) && !/ERR_/.test(e))).toEqual([]);
});
