import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.getByRole('heading', { name: 'Demo library' })).toBeVisible();
});

test('the Records tab groups vinyl tracks by record, several tracks sharing one record', async ({ page }) => {
  await page.getByRole('tab', { name: 'Records' }).click();
  await expect(page.getByText(/\d+ records/)).toBeVisible();

  const groups = page.locator('.record-group');
  const count = await groups.count();
  expect(count).toBeGreaterThan(0);
  const trackCounts = await groups.evaluateAll((els) => els.map((el) => el.querySelectorAll('tbody tr').length));
  expect(Math.max(...trackCounts)).toBeGreaterThan(1);

  await page.locator('.record-group .table-wrap button').first().click();
  await expect(page.getByRole('tab', { name: 'Next track' })).toHaveAttribute('aria-selected', 'true');
});

test('pitch range setting is available next to key notation', async ({ page }) => {
  await expect(page.getByLabel('Pitch range')).toBeVisible();
  await page.getByLabel('Pitch range').selectOption('6');
  await expect(page.getByLabel('Pitch range')).toHaveValue('6');
});

test('no key lock shows the key a record lands in at a chosen pitch', async ({ page }) => {
  await page.getByRole('tab', { name: 'Next track' }).click();
  await page.getByLabel('Find a track').fill('a');
  await page.locator('.pick-list button').first().click();

  await page.getByRole('button', { name: 'No key lock' }).click();
  await page.getByLabel('Pitch change, without key lock').fill('6');
  await expect(page.getByText(/At \+6% this lands in/)).toBeVisible();
});

test('quick manual entry corrects a track\'s key and BPM, and marks it as entered by you', async ({ page }) => {
  await page.getByRole('tab', { name: 'Next track' }).click();
  await page.getByLabel('Find a track').fill('a');
  await page.locator('.pick-list button').first().click();

  await page.getByLabel('Enter or correct the key').fill('3A');
  await page.getByLabel('Enter or correct the key').press('Tab');
  await page.getByLabel('Enter or correct the BPM').fill('128');
  await page.getByLabel('Enter or correct the BPM').press('Tab');

  await expect(page.getByText('3A - 128 BPM - entered by you')).toBeVisible();
});

test('a bad key entry shows an error instead of saving', async ({ page }) => {
  await page.getByRole('tab', { name: 'Next track' }).click();
  await page.getByLabel('Find a track').fill('a');
  await page.locator('.pick-list button').first().click();

  await page.getByLabel('Enter or correct the key').fill('not a key');
  await page.getByLabel('Enter or correct the key').press('Tab');
  await expect(page.getByText('Not a key we recognise. Try 8A, Am or A minor.')).toBeVisible();
});

test('the set builder shows a gentle note to flip the record or change it, never as an error', async ({ page }) => {
  await page.getByRole('tab', { name: 'Set builder' }).click();
  const adder = page.getByLabel('Add a track');

  await adder.fill('Lunar Embers');
  await page.locator('.set-builder .pick-list button', { hasText: 'Lunar Embers' }).click();
  await adder.fill('Stijist Stond: Salt Balcony');
  await page.locator('.set-builder .pick-list button', { hasText: 'Stijist Stond: Salt Balcony' }).click();
  await expect(page.getByText('Flip to side B.')).toBeVisible();
  await expect(page.locator('.set-transition', { hasText: 'Flip to side B.' })).not.toHaveClass(/warn/);

  await adder.fill('Salt Compass');
  await page.locator('.set-builder .pick-list button', { hasText: 'Salt Compass' }).click();
  await expect(page.getByText('Change record.')).toBeVisible();
});
