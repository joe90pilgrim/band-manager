import { test, expect } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

// g07: record a song, pitch it, advance a week, read the offers, sign one, schedule the single and play it,
// on a 390 px screen. g48: the pitch shows a pop-up, and the offers arrive (and are signed) in the inbox.
test('release: pitch, advance, sign, schedule and play the single', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await startGame(page);

  // A recording to work with: buy the first song, book the Indie Basement and print the master
  await page.getByRole('tab', { name: 'Studio' }).click();
  await page.getByRole('button', { name: 'Song catalogue' }).click();
  const catalogue = page.getByRole('dialog', { name: 'Song catalogue' });
  const buy = catalogue.getByRole('button', { name: /^Buy / }).first();
  const title = (await buy.getAttribute('aria-label'))!.replace(/^Buy /, '');
  await buy.click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('radio', { name: /^Indie Basement/ }).check();
  await page.getByRole('button', { name: /^Book Indie Basement/ }).click();
  await page.getByRole('button', { name: 'Record master' }).click();
  await expect(page.getByRole('status')).toContainText('is mastered');

  // The Release tab: the recording is ready, and there's no deal yet
  await page.getByRole('tab', { name: 'Release' }).click();
  await expect(page.getByRole('heading', { name: 'Release', level: 1 })).toBeVisible();
  await expect(page.getByText('No deal yet')).toBeVisible();
  const ready = page.locator('article.release-ready');
  await expect(ready).toHaveCount(1);
  const actions = page.getByText('Release actions left').locator('xpath=..').locator('strong');
  await expect(actions).toHaveText('1');

  // g48: pitching shows a pop-up from the bottom, not a line on the page
  await page.getByRole('button', { name: `Pitch ${title} to the labels` }).click();
  const slip = page.locator('.result-slip');
  await expect(slip).toHaveAttribute('role', 'status');
  await expect(slip).toContainText('Pitched');
  await expect(slip).toContainText('Replies next week');
  await expect(actions).toHaveText('0');
  await expect(ready.getByText('Labels are listening')).toBeVisible();
  await expect(page.getByText('Waiting to hear')).toBeVisible();
  await page.screenshot({ path: 'test/screens/release-popup.png', fullPage: true });
  await slip.getByRole('button', { name: 'Dismiss' }).click();
  await expect(slip).toHaveCount(0);

  // Advance a week: the offers arrive in the inbox, not on the Release tab, and the action is back
  await advanceWeek(page);
  await expect(actions).toHaveText('1');
  await page.getByRole('button', { name: /^Inbox: / }).click();
  const inbox = page.getByRole('dialog', { name: /^Inbox/ });
  const card = inbox.locator('article[data-offer-id]');
  // letters come first; move through the stack to the first offer
  for (let i = 0; i < 6 && (await card.count()) === 0; i++) await inbox.getByRole('button', { name: 'Next card' }).last().click();
  await expect(card).toHaveCount(1);
  await expect(card.getByText('Deal offer')).toBeVisible();
  await expect(card.getByText(/^Answer by week/)).toBeVisible();
  await expect(card.getByText('Advance', { exact: true })).toBeVisible();
  await expect(card.getByText('If ignored')).toBeVisible();
  await page.screenshot({ path: 'test/screens/release-offers.png', fullPage: true });

  // 390 px: no sideways scroll, and every button is a decent tap target
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const b of await card.getByRole('radio').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  // Sign from the inbox: the advance lands in the cash, and the deal shows on the Release tab
  const cash = page.getByText('Cash', { exact: true }).locator('xpath=..').locator('strong');
  const cashBefore = Number((await cash.innerText()).replace(/[^0-9]/g, ''));
  const labelName = (await card.locator('.decision-from-name').innerText()).trim();
  await card.getByRole('radio', { name: new RegExp(`^Sign with ${labelName}`, 'i') }).click();
  await expect(page.locator('.result-slip')).toContainText('Signed');
  if (await inbox.isVisible().catch(() => false)) await inbox.getByRole('button', { name: 'Close' }).click();
  expect(Number((await cash.innerText()).replace(/[^0-9]/g, ''))).toBeGreaterThan(cashBefore);
  await expect(page.getByLabel('Your deal')).toContainText(/Signed to/i);

  // Schedule the single for next week; it goes out through the label
  await ready.getByRole('button', { name: new RegExp(`^Release ${title} with`) }).click();
  const panel = page.getByLabel('Schedule a single');
  await expect(panel).toContainText(new RegExp(labelName, 'i'));
  await panel.getByRole('button', { name: 'Schedule the release' }).click();
  await expect(page.getByRole('status')).toContainText('is coming out in week');
  const single = page.locator('article.single-card');
  await expect(single).toHaveCount(1);
  await expect(single).toHaveAttribute('data-phase', 'scheduled');
  // g15: a single that went out through a label gets no "Push it yourself" panel
  await expect(single.getByLabel('Push it yourself')).toHaveCount(0);
  await expect(ready).toHaveCount(0);
  await expect(actions).toHaveText('0');

  // Next week it is out, and it plays
  await advanceWeek(page);
  await expect(single).toHaveAttribute('data-phase', 'live');
  await expect(single.getByText(/^Out this week/)).toBeVisible();
  // g48: the single's sales graph and this week's chart move
  await expect(single.getByRole('img', { name: /^Weekly sales/ })).toBeVisible();
  await single.getByRole('button', { name: `Play ${title}` }).click();
  const stop = single.getByRole('button', { name: `Stop ${title}` });
  await expect(stop).toBeVisible();
  await single.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test/screens/release-single.png', fullPage: true });
  await stop.click();
  await expect(single.getByRole('button', { name: `Play ${title}` })).toBeVisible();

  expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)/.test(e) && !/ERR_/.test(e))).toEqual([]);
});

// g15: a self-released single can be pushed with a video or a radio session, and the result turns up in the week summary.
test('release: push a self-released single with a video and a radio session', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await startGame(page);
  await page.getByRole('tab', { name: 'Studio' }).click();
  await page.getByRole('button', { name: 'Song catalogue' }).click();
  const catalogue = page.getByRole('dialog', { name: 'Song catalogue' });
  const buy = catalogue.getByRole('button', { name: /^Buy / }).first();
  const title = (await buy.getAttribute('aria-label'))!.replace(/^Buy /, '');
  await buy.click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('radio', { name: /^Indie Basement/ }).check();
  await page.getByRole('button', { name: /^Book Indie Basement/ }).click();
  await page.getByRole('button', { name: 'Record master' }).click();
  await expect(page.getByRole('status')).toContainText('is mastered');

  // Put it out ourselves: no pitch, no label
  await page.getByRole('tab', { name: 'Release' }).click();
  await page.locator('article.release-ready').getByRole('button', { name: `Release ${title} yourself` }).click();
  await page.getByLabel('Schedule a single').getByRole('button', { name: 'Schedule the release' }).click();
  const single = page.locator('article.single-card');
  await expect(single.getByText('Self-released')).toBeVisible();
  const panel = single.getByLabel('Push it yourself');
  await expect(panel).toBeVisible();

  // No Release action left this week, so both buttons say why
  await expect(panel.getByRole('button', { name: `Make a video for ${title}` })).toBeDisabled();
  await expect(panel).toContainText('No Release actions left');

  // Next week: book a video, then say it is booked and can't be booked twice
  await advanceWeek(page);
  await page.getByRole('tab', { name: 'Release' }).click();
  const cash = page.getByText('Cash', { exact: true }).locator('xpath=..').locator('strong');
  const cashBefore = Number((await cash.innerText()).replace(/[^0-9]/g, ''));
  const video = panel.getByRole('button', { name: `Make a video for ${title}` });
  await expect(video).toBeEnabled();
  for (const b of await panel.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await video.click();
  await expect(page.getByRole('status')).toContainText('is filmed');
  expect(Number((await cash.innerText()).replace(/[^0-9]/g, ''))).toBe(cashBefore - 150);
  await expect(video).toBeDisabled();
  await expect(panel).toContainText('Already done for this single');
  await page.screenshot({ path: 'test/screens/release-promo.png', fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // The result is in the summary
  await page.getByRole('button', { name: 'End week' }).click();
  const anyway = page.getByRole('button', { name: 'End it anyway' });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
  await expect(page.getByRole('heading', { name: /in review$/ })).toBeVisible();
  const seen: string[] = [];
  const next = page.getByRole('button', { name: 'Next card' });
  for (;;) {
    seen.push(await page.locator('article.zine-card').innerText());
    if (!(await next.isVisible().catch(() => false))) break;
    await next.click();
  }
  const text = seen.join('\n');
  expect(text).toMatch(/Buzz (up|held)/);
  expect(text).toMatch(/doing it yourself/);
  expect(text).toContain(title);
  expect(text.toLowerCase()).toContain('video');
  await page.getByRole('button', { name: /^On to week/ }).click();

  expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)/.test(e) && !/ERR_/.test(e))).toEqual([]);
});
