import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const fixture = (name: string): string => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));

/**
 * The counts every pile header shows, worked out by hand from tests/fixtures/dig.csv with Anchor
 * (8A, 128 BPM) in the middle and a tempo tolerance of 6 BPM:
 *
 *   same     Same One 130, Same Two 126, Same Three 150   3 in the key, 2 of them in tempo
 *   up       Up One 128 (9A)                              1 and 1
 *   boost    Boost One 128, Boost Two 129 (10A)           2 and 2
 *   relative Rel One 128 (8B)                             1 and 1
 *   down     Down One 128, Down Two 200 (7A)              2 and 1
 *
 * Far One (3A) has no relation to 8A and SNARE9 is a one-shot, so neither may appear anywhere.
 */
const EXPECTED = [
  { kind: 'same', count: '2 in tempo of 3' },
  { kind: 'up', count: '1 in tempo of 1' },
  { kind: 'boost', count: '2 in tempo of 2' },
  { kind: 'relative', count: '1 in tempo of 1' },
  { kind: 'down', count: '1 in tempo of 2' },
];

async function importFixture(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Library file').setInputFiles(fixture('dig.csv'));
  await page.getByRole('button', { name: /Import 12 rows/ }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
}

test('lands on the Dig screen after an import', async ({ page }) => {
  await importFixture(page);
  await expect(page.getByRole('tab', { name: 'Dig' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Pick any track in the list')).toBeVisible();
});

test('a click on a track fills the five piles with the counts of its jumps', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();

  await expect(page.locator('.dig-centre-title')).toHaveText('Anchor');
  for (const { kind, count } of EXPECTED) {
    await expect(page.locator(`.dig-pile[data-pile="${kind}"] .dig-pile-count`)).toHaveText(count);
  }
  await expect(page.locator('.dig-counter').first()).toContainText('9');
  await expect(page.locator('.dig-counter').nth(1)).toContainText('7');
  await expect(page.locator('.dig-counter').nth(2)).toContainText('2');

  const onTheTable = await page.locator('.dig-card-title').allInnerTexts();
  expect(onTheTable).not.toContain('Far One');
  expect(onTheTable).not.toContain('SNARE9');
  expect(onTheTable).not.toContain('Anchor');
});

test('flipping a pile brings another card to the front, and clicking one digs on', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();

  const pile = page.locator('.dig-pile[data-pile="same"]');
  const front = pile.locator('.dig-card.front .dig-card-title');
  const before = await front.innerText();
  await pile.focus();
  await page.keyboard.press('ArrowDown');
  await expect(front).not.toHaveText(before);

  // The card that is now in front becomes the new middle, and the trail remembers where we were.
  const next = await front.innerText();
  await pile.locator('.dig-card.front').click();
  await expect(page.locator('.dig-centre-title')).toHaveText(next);
  await expect(page.locator('.dig-crumb')).toHaveCount(2);

  await page.keyboard.press('Backspace');
  await expect(page.locator('.dig-centre-title')).toHaveText('Anchor');
  await expect(page.locator('.dig-crumb')).toHaveCount(1);
});

test('samples are hidden behind a count until you ask for them', async ({ page }) => {
  await importFixture(page);
  await expect(page.locator('.dig-count')).toHaveText('11 of 12');
  const pill = page.getByRole('button', { name: 'Samples 1' });
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
  await pill.click();
  await expect(page.locator('.dig-count')).toHaveText('12 of 12');
  await expect(page.getByRole('button', { name: /SNARE9/ })).toBeVisible();
});

test('the settings on the board survive a reload', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /\+2 boost/ }).click();
  await page.getByLabel('Maximum per pile').fill('4');
  await expect(page.locator('.dig-pile[data-pile="boost"]')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await expect(page.getByRole('button', { name: /\+2 boost/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByLabel('Maximum per pile')).toHaveValue('4');
  await expect(page.locator('.dig-pile')).toHaveCount(4);

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('.dig-pile')).toHaveCount(5);
});

test('a counter narrows the table to what is in tempo', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.getByRole('button', { name: /in tempo/ }).first().click();
  await expect(page.locator('.dig-pile[data-pile="same"] .dig-card')).toHaveCount(2);
  await expect(page.locator('.dig-card-title', { hasText: 'Same Three' })).toHaveCount(0);
});

test('the theme toggle is remembered', async ({ page }) => {
  await importFixture(page);
  // Playwright runs with the light colour scheme, so the toggle offers dark.
  await expect(page.locator('.theme-toggle')).toHaveText('Dark');
  await page.locator('.theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.theme-toggle')).toHaveText('Light');
});

test.describe('with motion switched off', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the board does everything it does with motion, and animates nothing', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().click();
    await expect(page.locator('.dig-centre-title')).toHaveText('Anchor');

    const pile = page.locator('.dig-pile[data-pile="same"]');
    const front = pile.locator('.dig-card.front .dig-card-title');
    const before = await front.innerText();
    await pile.focus();
    await page.keyboard.press('ArrowDown');
    await expect(front).not.toHaveText(before);

    await pile.locator('.dig-card.front').click();
    await expect(page.locator('.dig-centre-title')).not.toHaveText('Anchor');
    // No card ever takes off towards the middle, and nothing is left flying over the page.
    await expect(page.locator('.dig-flyer')).toHaveCount(0);
    await expect(page.locator('.dig-crumb')).toHaveCount(2);
  });
});
