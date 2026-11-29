import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { waitForStored } from './persisted';

const fixture = (name: string): string => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));

test('loads the demo library and shows the import report', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Crate Compass' })).toBeVisible();
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.locator('.stat').filter({ hasText: 'Tracks' }).locator('dd')).toHaveText('300');
  await expect(page.locator('.stat').filter({ hasText: 'Duplicates' }).locator('dd')).toHaveText('2');
  await expect(page.locator('tbody tr')).toHaveCount(25);
});

test('switches the key notation', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Library file').setInputFiles(fixture('rekordbox.xml'));
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.getByText('Import report: rekordbox XML')).toBeVisible();
  const key = page.locator('tbody tr').first().locator('td.key');
  await expect(key).toHaveText('8A');
  await page.getByLabel('Key notation').selectOption('open-key');
  await expect(key).toHaveText('1m');
  await page.getByLabel('Key notation').selectOption('musical');
  await expect(key).toHaveText('A minor');
});

test('shows the column guess for a CSV and imports after confirmation', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Library file').setInputFiles(fixture('library.csv'));
  await expect(page.getByRole('heading', { name: 'Check the columns' })).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('0');
  await expect(page.getByLabel('Key', { exact: true })).toHaveValue('3');
  await expect(page.getByLabel('Label', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Import 8 rows' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.locator('.stat').filter({ hasText: 'Tracks' }).locator('dd')).toHaveText('7');
  await expect(page.locator('.stat').filter({ hasText: 'Unreadable rows' }).locator('dd')).toHaveText('1');
});

test('explains what is wrong with a damaged file', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Library file').setInputFiles(fixture('rekordbox-malformed.xml'));
  await expect(page.getByRole('alert')).toContainText('cut off');
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
});

test('works with the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('.dig-stage')).toBeVisible();
});

test('the imported library survives a reload, and "Clear my data" removes it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();

  await waitForStored(page, 'library');

  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Clear my data' }).click();
  await expect(page.getByRole('button', { name: 'Try the demo library' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Try the demo library' })).toBeVisible();
});

test('"Clear my data" asks first: dismissing the confirmation keeps the library', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();

  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('button', { name: 'Clear my data' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
});

test('a set survives a smaller re-import by id, and honestly reports what is missing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();

  await page.getByRole('tab', { name: 'Set builder' }).click();
  const adder = page.getByLabel('Search title or artist');
  await adder.fill('a');
  await page.locator('.set-builder .picker-row').first().click();
  await expect(page.locator('.set-row')).toHaveCount(1);

  await page.getByRole('tab', { name: 'Report' }).click();
  await page.getByRole('button', { name: 'Import another file' }).click();
  await page.getByLabel('Library file').setInputFiles(fixture('library.csv'));
  await expect(page.getByRole('heading', { name: 'Check the columns' })).toBeVisible();
  await page.getByRole('button', { name: 'Import 8 rows' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.getByText('Import report: CSV')).toBeVisible();

  await page.getByRole('tab', { name: 'Set builder' }).click();
  await expect(page.getByText(/not found in the current library/)).toBeVisible();
  await expect(page.locator('.set-row-missing')).toHaveCount(1);
});
