import { test, expect } from '@playwright/test';
import { startGame, advanceWeek } from './helpers';

// g06: license a song, book Indie, move faders, preview, record, on a 390 px screen.
test('studio: license, book Indie, mix, preview and record', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await startGame(page);
  await page.getByRole('tab', { name: 'Studio' }).click();
  await expect(page.getByRole('heading', { name: 'Studio', level: 1 })).toBeVisible();
  const cash = page.getByText('Cash', { exact: true }).locator('xpath=..').locator('strong');
  const startCash = Number((await cash.innerText()).replace(/[^0-9]/g, ''));

  // License: buy the first song in the catalogue
  await page.getByRole('button', { name: 'Song catalogue' }).click();
  const catalogue = page.getByRole('dialog', { name: 'Song catalogue' });
  await expect(catalogue).toBeVisible();
  const buy = catalogue.getByRole('button', { name: /^Buy / }).first();
  const title = (await buy.getAttribute('aria-label'))!.replace(/^Buy /, '');
  await buy.click();
  await expect(page.locator('.result-slip')).toContainText(title);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('article', { name: title })).toBeVisible();

  // g16: every tier card says what it gives you besides takes
  const tiers = page.locator('.tier-card');
  await expect(tiers.filter({ hasText: 'Rehearsal Garage' })).toContainText('Smells of damp');
  await expect(tiers.filter({ hasText: 'Indie Basement' })).toContainText('A bit of producer help');
  await expect(tiers.filter({ hasText: 'The Palace' })).toContainText('A proper producer: songs come out catchier');

  // Book the Indie Basement for it (buying it picked it already)
  await page.getByRole('radio', { name: /^Indie Basement/ }).check();
  await page.getByRole('button', { name: /^Book Indie Basement/ }).click();
  await expect(page.locator('.result-slip')).toContainText('3 takes');
  await expect(page.getByRole('radio', { name: /^Use take / })).toHaveCount(3);
  await expect(page.getByText('Studio actions left').locator('xpath=..').locator('strong')).toHaveText('1');
  expect(Number((await cash.innerText()).replace(/[^0-9]/g, ''))).toBeLessThan(startCash - 450 + 1);

  // Move faders: vocals up 2 dB, drums down 1 dB, with the keyboard like a real slider
  const vocals = page.getByRole('slider', { name: 'Vocals level' });
  await vocals.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(vocals).toHaveValue('2');
  const drums = page.getByRole('slider', { name: 'Drums level' });
  await drums.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft');
  await expect(drums).toHaveValue('-1');

  // Preview: sound starts within 1.5 s of the tap, from the real studio banks rather than the demo stand-in
  const audioLine = page.locator('.audio-line');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Play preview' }).click();
  await expect(audioLine).toHaveAttribute('data-audio-status', 'playing', { timeout: 5000 });
  const startMs = Date.now() - t0;
  console.log(`preview start: ${startMs} ms`);
  expect(startMs).toBeLessThan(1500);
  await expect(audioLine.getByText('Demo sound')).toHaveCount(0);
  await page.screenshot({ path: 'test/screens/studio-session.png', fullPage: true });

  // 390 px: no sideways scroll, and the session's controls are decent tap targets
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const b of await page.locator('.session').getByRole('button').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }

  // Record the master: it shows under Recordings, straight from the RecordingRecord in the state
  await page.getByRole('button', { name: 'Record master' }).click();
  await expect(page.locator('.result-slip')).toContainText('is mastered');
  const rec = page.locator('article.song-card[data-recording-id]');
  await expect(rec).toHaveCount(1);
  await expect(rec).toHaveAttribute('aria-label', title);
  expect(await rec.getAttribute('data-plan-hash')).toMatch(/^[0-9a-f]{64}$/);
  await expect(rec.getByText('Hit potential')).toBeVisible();
  await expect(rec.getByText(/Studio added \+\d\.\d to production/)).toBeVisible();   // g16
  await expect(rec.getByText('Studio added +3 to the hook')).toBeVisible();
  await expect(page.locator('.session')).toHaveCount(0);

  // The recording plays back too
  await rec.getByRole('button', { name: `Play ${title}` }).click();
  const stop = rec.getByRole('button', { name: `Stop ${title}` });
  await expect(stop).toBeVisible();
  await expect(page.locator('.studio-screen')).toBeVisible();
  await rec.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test/screens/studio-recorded.png', fullPage: true });
  await stop.click();
  await expect(rec.getByRole('button', { name: `Play ${title}` })).toBeVisible();

  expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)/.test(e) && !/ERR_/.test(e))).toEqual([]);
});
