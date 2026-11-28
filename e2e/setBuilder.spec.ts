import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.getByRole('heading', { name: 'Demo library' })).toBeVisible();
  await page.getByRole('tab', { name: 'Set builder' }).click();
});

test('adds tracks, shows the transition between them, and reorders with the keyboard', async ({ page }) => {
  const adder = page.getByLabel('Add a track');
  await adder.fill('a');
  const results = page.locator('.set-builder .pick-list button');
  const firstLabel = (await results.first().textContent()) ?? '';
  const secondLabel = (await results.nth(1).textContent()) ?? '';
  await results.first().click();
  await adder.fill('a');
  await page.locator('.set-builder .pick-list button').nth(1).click();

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
  await page.getByLabel('Add a track').fill('a');
  await page.locator('.set-builder .pick-list button').first().click();
  await expect(page.locator('.set-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.set-row')).toHaveCount(0);
  await expect(page.getByText('Add tracks above to start building a set.')).toBeVisible();
});

test('"Clear set" asks first, and dismissing the confirmation keeps the set', async ({ page }) => {
  await page.getByLabel('Add a track').fill('a');
  await page.locator('.set-builder .pick-list button').first().click();
  await expect(page.locator('.set-row')).toHaveCount(1);

  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('button', { name: 'Clear set' }).click();
  await expect(page.locator('.set-row')).toHaveCount(1);

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Clear set' }).click();
  await expect(page.locator('.set-row')).toHaveCount(0);
});

test('the bridge tool searches both ends and either offers a route or says plainly that none exists', async ({ page }) => {
  await page.getByLabel('Start track').fill('a');
  await page.locator('.bridge-tool .pick-list button').first().click();
  await page.getByLabel('End track').fill('a');
  await page.locator('.bridge-tool .pick-list button').nth(1).click();
  await page.getByRole('button', { name: 'Find route' }).click();

  const routeFound = page.locator('.route-option').first();
  const noRoute = page.getByText(/No route of \d+ tracks? connects these two/);
  await expect(routeFound.or(noRoute)).toBeVisible();

  if (await routeFound.isVisible()) {
    await routeFound.getByRole('button', { name: 'Use this route' }).click();
    await expect(page.locator('.set-row').first()).toBeVisible();
  }
});

test('print only shows the set list, in black on white, with nothing left taking up space', async ({ page }) => {
  await page.getByLabel('Add a track').fill('a');
  await page.locator('.set-builder .pick-list button').first().click();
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

  await page.getByLabel('Add a track').fill('a');
  await page.locator('.set-builder .pick-list button').first().click();

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
});
