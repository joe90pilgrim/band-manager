import { test, expect } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

// g08: buy a song, book a gig with a ticket price, advance the week and read the gig report, on a 390 px screen.
test('gigs: book a gig, advance, read the report', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await startGame(page);

  // Something to play: buy the first song in the catalogue
  await page.getByRole('tab', { name: 'Studio' }).click();
  await page.getByRole('button', { name: 'Song catalogue' }).click();
  const catalogue = page.getByRole('dialog', { name: 'Song catalogue' });
  const title = (await catalogue.getByRole('button', { name: /^Buy / }).first().getAttribute('aria-label'))!.replace(/^Buy /, '');
  await catalogue.getByRole('button', { name: /^Buy / }).first().click();
  await page.getByRole('button', { name: 'Close' }).click();

  // The Gigs tab: venues with a style badge and the expected crowd and payout
  await page.getByRole('tab', { name: 'Live' }).click();
  await expect(page.getByRole('heading', { name: 'Live', level: 1 })).toBeVisible();
  await expect(page.getByText(`Opens with "${title}"`)).toBeVisible();
  const venues = page.locator('article.venue-card');
  await expect.poll(async () => venues.count()).toBeGreaterThanOrEqual(6);
  const badges = await venues.evaluateAll((els) => els.map((el) => el.getAttribute('data-badge')));
  for (const b of badges) expect(['greatFit', 'risky', 'clash']).toContain(b);
  const first = venues.first();
  await expect(first.locator('.style-badge')).toBeVisible();
  await expect(first.locator('.crowd-range')).toContainText('people');
  await expect(first.locator('.payout-range')).toContainText('to');
  const actions = page.getByText('Live actions left').locator('xpath=..').locator('strong');
  await expect(actions).toHaveText('2');

  // Price: the stepper moves it, and the payout range moves with it
  const venueName = (await first.getAttribute('aria-label'))!;
  const payoutBefore = await first.locator('.payout-range').innerText();
  await first.getByRole('button', { name: 'Raise the ticket price' }).click();
  await first.getByRole('button', { name: 'Raise the ticket price' }).click();
  await expect(first.locator('.payout-range')).not.toHaveText(payoutBefore);

  // 390 px: no sideways scroll, and the venue's buttons are decent tap targets
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const b of await first.getByRole('button').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }

  // Book it for this week: it uses a Gigs action and shows up under Booked
  await first.getByRole('button', { name: new RegExp(`^Book ${venueName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).click();
  await expect(page.locator('.result-slip')).toContainText(`Booked ${venueName}`);
  await expect(actions).toHaveText('1');
  await expect(page.getByRole('region', { name: "This week's plan" }).getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('No gigs played yet.')).toBeVisible();

  // Advance the week: the gig is played and the report card appears
  await advanceWeek(page);
  await expect(actions).toHaveText('2');
  const report = page.locator('article.gig-report');
  await expect(report).toHaveCount(1);
  await expect(report.getByText('Playing', { exact: true })).toBeVisible();
  await expect(report.getByText('Crowd fit', { exact: true })).toBeVisible();
  await expect(report.getByText('Overall', { exact: true })).toBeVisible();
  await expect(report.locator('.report-headline')).not.toBeEmpty();
  await expect(report.getByText('Net money')).toBeVisible();
  await expect(report.getByText('Hype', { exact: true })).toBeVisible();
  await expect(report).toContainText(venueName);
  await expect(page.getByRole('region', { name: "This week's plan" })).toHaveCount(0);
  await page.screenshot({ path: 'test/screens/gigs-report.png', fullPage: true });

  const overflowAfter = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflowAfter).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
