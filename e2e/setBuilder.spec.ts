import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

const fixture = (name: string): string => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Set builder' }).click();
});

test('adds tracks, shows the transition between them, and reorders with the keyboard', async ({ page }) => {
  const adder = page.getByLabel('Search title or artist');
  await adder.fill('a');
  const results = page.locator('.set-builder .picker-row');
  const titleOf = async (row: Locator): Promise<string> => ((await row.locator('.picker-row-title').textContent()) ?? '').trim();
  const firstLabel = await titleOf(results.first());
  const secondLabel = await titleOf(results.nth(1));
  await results.first().click();
  await adder.fill('a');
  await page.locator('.set-builder .picker-row').nth(1).click();

  const rows = page.locator('.set-row');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('.set-transition')).toHaveCount(1);
  await expect(rows.first()).toContainText(firstLabel.trim());

  await rows.first().focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(rows.nth(1)).toContainText(firstLabel.trim());
  await expect(rows.first()).toContainText(secondLabel.trim());
});

test('removes a track from the set', async ({ page }) => {
  await page.getByLabel('Search title or artist').fill('a');
  await page.locator('.set-builder .picker-row').first().click();
  await expect(page.locator('.set-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.set-row')).toHaveCount(0);
  await expect(page.getByText('Add tracks from the list to start building a set.')).toBeVisible();
});

test('"Clear set" asks first, and dismissing the confirmation keeps the set', async ({ page }) => {
  await page.getByLabel('Search title or artist').fill('a');
  await page.locator('.set-builder .picker-row').first().click();
  await expect(page.locator('.set-row')).toHaveCount(1);

  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('button', { name: 'Clear set' }).click();
  await expect(page.locator('.set-row')).toHaveCount(1);

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Clear set' }).click();
  await expect(page.locator('.set-row')).toHaveCount(0);
});

test('the bridge tool searches both ends and either offers a route or says plainly that it found none', async ({ page }) => {
  await page.getByLabel('Start track').fill('a');
  await page.locator('.bridge-tool .pick-list button').first().click();
  await page.getByLabel('End track').fill('a');
  await page.locator('.bridge-tool .pick-list button').nth(1).click();
  await page.getByRole('button', { name: 'Find route' }).click();

  const routeFound = page.locator('.route-option').first();
  const noRoute = page.getByText(/No route found with this length/);
  await expect(routeFound.or(noRoute)).toBeVisible();

  if (await routeFound.isVisible()) {
    await routeFound.getByRole('button', { name: 'Use this route' }).click();
    await expect(page.locator('.set-row').first()).toBeVisible();
  }
});

test('changing the length drops the answer that belonged to the old one', async ({ page }) => {
  await page.getByLabel('Start track').fill('a');
  await page.locator('.bridge-tool .pick-list button').first().click();
  await page.getByLabel('End track').fill('a');
  await page.locator('.bridge-tool .pick-list button').nth(1).click();
  await page.getByRole('button', { name: 'Find route' }).click();

  const routeFound = page.locator('.route-option').first();
  const noRoute = page.getByText(/No route found with this length/);
  await expect(routeFound.or(noRoute)).toBeVisible();

  // The answer was about four tracks: with seven in the box it says nothing, so it is gone.
  await page.getByLabel('Number of tracks in the bridge').fill('7');
  await expect(routeFound).toBeHidden();
  await expect(noRoute).toBeHidden();

  await page.getByRole('button', { name: 'Find route' }).click();
  await expect(routeFound.or(noRoute)).toBeVisible();
});

test('a track without a key is told it will never bridge, whatever the length', async ({ page }) => {
  await page.getByRole('tab', { name: 'Report' }).click();
  await page.getByRole('button', { name: 'Import another file' }).click();
  await page.getByLabel('Library file').setInputFiles(fixture('library.csv'));
  await page.getByRole('button', { name: /^Import \d+ rows$/ }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.locator('.stat').filter({ hasText: 'Tracks' }).locator('dd')).toHaveText('7');
  await page.getByRole('tab', { name: 'Set builder' }).click();

  // Brass Meridian is the row in that file with an empty key column.
  await page.getByLabel('Start track').fill('Brass Meridian');
  await page.locator('.bridge-tool .pick-list button').first().click();
  await page.getByLabel('End track').fill('Glass Harbour');
  await page.locator('.bridge-tool .pick-list button').first().click();

  const keyless = page.getByText(/has no key, so no length will work/);
  await expect(keyless).toBeVisible();
  await page.getByRole('button', { name: 'Find route' }).click();
  await expect(keyless).toBeVisible();
  await expect(page.getByText(/No route found with this length/)).toBeHidden();
});

test('print only shows the set list, in black on white, with nothing left taking up space', async ({ page }) => {
  await page.getByLabel('Search title or artist').fill('a');
  await page.locator('.set-builder .picker-row').first().click();
  await expect(page.locator('.set-row')).toHaveCount(1);

  await page.emulateMedia({ media: 'print' });
  // A plain tag selector, not getByRole: once display becomes none the element drops out of the
  // accessibility tree, so a role-based locator can no longer resolve it to check its style.
  const header = page.locator('h1');
  expect(await header.evaluate((el) => getComputedStyle(el).display)).toBe('none');

  const printOnly = page.locator('.print-only');
  expect(await printOnly.evaluate((el) => getComputedStyle(el).display)).toBe('block');
  expect(await printOnly.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(0, 0, 0)');
  await expect(printOnly.locator('li')).toHaveCount(1);
});

test('health check reports a clean set and export buttons produce a file', async ({ page }) => {
  await expect(page.getByText('No issues found: this set is clean.')).toBeVisible();

  await page.getByLabel('Search title or artist').fill('a');
  await page.locator('.set-builder .picker-row').first().click();

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
});

test('a set pointing at tracks from another library is never reported as clean', async ({ page }) => {
  await page.getByLabel('Search title or artist').fill('a');
  await page.locator('.set-builder .picker-row').first().click();
  await expect(page.locator('.set-row')).toHaveCount(1);

  // Import a different library: the set is still there, but its tracks are not.
  await page.getByRole('tab', { name: 'Report' }).click();
  await page.getByRole('button', { name: 'Import another file' }).click();
  await page.getByLabel('Library file').setInputFiles(fixture('rekordbox.xml'));
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.getByText('Import report: rekordbox XML')).toBeVisible();

  await page.getByRole('tab', { name: 'Set builder' }).click();
  await expect(page.locator('.set-row-missing')).toHaveCount(1);
  await expect(page.getByText('No issues found: this set is clean.')).toHaveCount(0);
  await expect(page.getByText(/Track 1 is not in this library/)).toBeVisible();
});
