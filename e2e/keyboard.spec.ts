import { expect, test } from '@playwright/test';

test('focus moves into the workspace after "Try the demo library", not to the document body', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  const tag = await page.evaluate(() => document.activeElement?.tagName);
  expect(tag).not.toBe('BODY');
});

test('picking a row with the keyboard moves focus into the Dig screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.getByRole('tab', { name: 'Library' }).click();
  await page.locator('.grid-row.selectable').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Dig' })).toHaveAttribute('aria-selected', 'true');
  const tag = await page.evaluate(() => document.activeElement?.tagName);
  expect(tag).not.toBe('BODY');
});

test('the focus never rests on the body while a picked row opens the Dig screen', async ({ page }) => {
  // The check above reads the focus after the tab is selected; this one reads it at the very moment the Dig tab is
  // selected, so a focus move that waits for the next paint fails every time, not only on a busy machine.
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.getByRole('tab', { name: 'Library' }).click();
  await page.locator('.grid-row.selectable').first().focus();
  await page.evaluate(() => {
    const dig = document.querySelector('#tab-dig');
    const seen: string[] = [];
    (window as unknown as { focusAtSelect: string[] }).focusAtSelect = seen;
    if (!dig) return;
    new MutationObserver(() => {
      if (dig.getAttribute('aria-selected') === 'true') seen.push(document.activeElement?.tagName ?? 'NONE');
    }).observe(dig, { attributes: true, attributeFilter: ['aria-selected'] });
  });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Dig' })).toHaveAttribute('aria-selected', 'true');
  const seen = await page.evaluate(() => (window as unknown as { focusAtSelect: string[] }).focusAtSelect);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen).not.toContain('BODY');
});

test('arrow keys move the tab list and activate a tab without a click', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.getByRole('tab', { name: 'Dig' }).focus();
  await page.keyboard.press('ArrowRight');
  // The order is Dig, Key wheel, Library, Records, Set builder, Report.
  await expect(page.getByRole('tab', { name: 'Key wheel' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Key wheel' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Library' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Dig' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Report' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Dig' })).toHaveAttribute('aria-selected', 'true');
});

test('the tabs stand in the order Dig, Key wheel, Library, Records, Set builder, Report', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.getByRole('tab')).toHaveText(['Dig', 'Key wheel', 'Library', 'Records', 'Set builder', 'Report']);
});

test('arrow keys move focus through the library list past the rendered rows', async ({ page }) => {
  await page.goto('/?demoCount=10000');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.getByRole('tab', { name: 'Library' }).click();
  const list = page.locator('.virtual-list');
  await list.locator('.grid-row.selectable').first().focus();
  for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowDown');
  const scrollTop = await list.evaluate((el) => el.scrollTop);
  expect(scrollTop).toBeGreaterThan(0);
  const tag = await page.evaluate(() => document.activeElement?.tagName);
  expect(tag).toBe('BUTTON');
});

test('the key wheel selects a segment with Enter and with Space, without scrolling the page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.getByRole('tab', { name: 'Key wheel' }).click();
  const segment = page.locator('.wheel-segment:not(.empty)').first();
  await segment.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.key-list')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.key-list')).toBeHidden();

  const scrollBefore = await page.evaluate(() => window.scrollY);
  await segment.focus();
  await page.keyboard.press(' ');
  await expect(page.locator('.key-list')).toBeVisible();
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(scrollAfter).toBe(scrollBefore);
});
