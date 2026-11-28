import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.getByRole('heading', { name: 'Demo library' })).toBeVisible();
});

test('library view searches and filters, and picking a track opens the next track panel', async ({ page }) => {
  await page.getByRole('tab', { name: 'Library' }).click();
  await expect(page.getByText('300 of 300 tracks')).toBeVisible();

  await page.getByLabel('Search title or artist').fill('zzzzznotfound');
  await expect(page.getByText('0 of 300 tracks')).toBeVisible();
  await page.getByLabel('Search title or artist').fill('');
  await expect(page.getByText('300 of 300 tracks')).toBeVisible();

  await page.getByLabel('Minimum BPM').fill('170');
  await expect(page.getByText(/\d+ of 300 tracks/)).not.toHaveText('300 of 300 tracks');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('300 of 300 tracks')).toBeVisible();

  await page.locator('.grid-row.selectable').first().click();
  await expect(page.getByRole('tab', { name: 'Next track' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.next-track h2')).toBeVisible();
});

test('next track panel ranks suggestions and the safe-only filter narrows them', async ({ page }) => {
  await page.getByRole('tab', { name: 'Next track' }).click();
  await page.getByLabel('Find a track').fill('a');
  await page.locator('.pick-list button').first().click();
  await expect(page.locator('.next-track h2')).toBeVisible();
  const before = await page.locator('.match-row').count();
  expect(before).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Safe only' }).click();
  await expect(page.getByRole('button', { name: 'Safe only' })).toHaveAttribute('aria-pressed', 'true');
  const after = await page.locator('.match-row').count();
  expect(after).toBeLessThanOrEqual(before);
});

test('the key wheel highlights a selected track and zooms into a key on click', async ({ page }) => {
  await page.getByRole('tab', { name: 'Key wheel' }).click();
  await expect(page.locator('.wheel')).toBeVisible();
  await expect(page.locator('.wheel-segment')).toHaveCount(24);

  const segment = page.locator('.wheel-segment:not(.empty)').first();
  await segment.click();
  await expect(page.locator('.wheel-zoom')).toBeVisible();
  await expect(page.locator('.wheel-zoom .pick-list button').first()).toBeVisible();

  await page.locator('.wheel-zoom .pick-list button').first().click();
  await expect(page.getByRole('tab', { name: 'Key wheel' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/Best connections from/)).toBeVisible();
});

test('key notation choice applies across tabs', async ({ page }) => {
  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByLabel('Key notation').selectOption('musical');
  const firstKey = page.locator('.grid-row.selectable').first().locator('.key');
  await expect(firstKey).toContainText(/major|minor/);
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.locator('td.key').first()).toContainText(/major|minor/);
});
