import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function openDemo(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
}

const legendButton = (page: Page) => page.getByRole('button', { name: 'Legend', exact: true });

for (const tab of ['Dig', 'Key wheel', 'Library', 'Records', 'Set builder', 'Report']) {
  test(`the legend opens and closes on ${tab}, from the button, with Esc and with its own close button`, async ({ page }) => {
    await openDemo(page);
    await page.getByRole('tab', { name: tab }).click();
    await expect(legendButton(page)).toBeVisible();
    await expect(page.locator('.legend-card')).toHaveCount(0);

    await legendButton(page).click();
    await expect(page.locator('.legend-card')).toBeVisible();
    await expect(legendButton(page)).toHaveAttribute('aria-expanded', 'true');

    await page.keyboard.press('Escape');
    await expect(page.locator('.legend-card')).toHaveCount(0);
    await expect(legendButton(page)).toBeFocused();

    await legendButton(page).click();
    await expect(page.locator('.legend-card')).toBeVisible();
    await legendButton(page).click();
    await expect(page.locator('.legend-card')).toHaveCount(0);

    await legendButton(page).click();
    await page.getByRole('button', { name: 'Close the legend' }).click();
    await expect(page.locator('.legend-card')).toHaveCount(0);
  });
}

test('the legend button sits fixed at the bottom right, and the card is over the page only while open', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openDemo(page);
  const box = (await legendButton(page).boundingBox()) as { x: number; y: number; width: number; height: number };
  expect(box.x + box.width).toBeGreaterThan(1366 - 40);
  expect(box.y + box.height).toBeGreaterThan(768 - 40);
  // Fixed: it stays put when the page scrolls.
  await page.getByRole('tab', { name: 'Report' }).click();
  await page.mouse.wheel(0, 400);
  const after = (await legendButton(page).boundingBox()) as { x: number; y: number };
  expect(Math.round(after.x)).toBe(Math.round(box.x));
  expect(Math.round(after.y)).toBe(Math.round(box.y));
  // The card fits the window and is gone from the page when closed.
  await legendButton(page).click();
  const card = (await page.locator('.legend-card').boundingBox()) as { y: number; height: number };
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.y + card.height).toBeLessThanOrEqual(768);
  await page.keyboard.press('Escape');
  await expect(page.locator('.legend-card')).toHaveCount(0);
});

test('a press outside the legend closes it', async ({ page }) => {
  await openDemo(page);
  await legendButton(page).click();
  await expect(page.locator('.legend-card')).toBeVisible();
  await page.locator('.picker-search input').click();
  await expect(page.locator('.legend-card')).toHaveCount(0);
});

test('the legend explains the five jumps with the marks and sentences the columns use', async ({ page }) => {
  await openDemo(page);
  await legendButton(page).click();
  const card = page.locator('.legend-card');
  for (const [tag, name] of [
    ['=', 'Same key'],
    ['+1', '+1 up'],
    ['+2', '+2 boost'],
    ['rel', 'Relative'],
    ['-1', '-1 down'],
  ] as const) {
    const row = card.locator('.legend-kinds li', { hasText: name });
    await expect(row.locator('.legend-mark')).toHaveText(tag);
    await expect(row.locator('b')).toHaveText(name);
  }
  // The names and marks are the ones on the pills of the Dig screen.
  await page.keyboard.press('Escape');
  const pills = await page.locator('.dig-kinds .pill.kind').allInnerTexts();
  for (const name of ['Same key', '+1 up', '+2 boost', 'Relative', '-1 down']) expect(pills.join(' | ')).toContain(name);
  await legendButton(page).click();
  // Marks and icons beyond the five jumps.
  await expect(card).toContainText('same tempo');
  await expect(card).toContainText('pitch +2.1%');
  await expect(card).toContainText('beyond \u00b110%');
  await expect(card).toContainText('hollow dot');
  await expect(card).toContainText('No direct fit');
  await expect(card).toContainText('Fits with pitch');
  await expect(card.locator('.legend-keys .kg')).toHaveCount(2);
  // No em or en dash anywhere in it.
  expect(await card.innerText()).not.toMatch(/[\u2013\u2014]/);
});

test('the legend names the pitch range picked in the header', async ({ page }) => {
  await openDemo(page);
  await page.locator('#pitch-range').selectOption('16');
  await legendButton(page).click();
  await expect(page.locator('.legend-card')).toContainText('beyond \u00b116%');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the legend button is a thumb target, and the card fits the screen', async ({ page }) => {
    await openDemo(page);
    const box = (await legendButton(page).boundingBox()) as { width: number; height: number };
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await legendButton(page).tap();
    // Measured once the card has settled: it slides in.
    await page.waitForTimeout(400);
    const card = (await page.locator('.legend-card').boundingBox()) as { x: number; y: number; width: number; height: number };
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(390);
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y + card.height).toBeLessThanOrEqual(844);
    const close = (await page.getByRole('button', { name: 'Close the legend' }).boundingBox()) as { width: number; height: number };
    expect(close.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: 'Close the legend' }).tap();
    await expect(page.locator('.legend-card')).toHaveCount(0);
  });
});
