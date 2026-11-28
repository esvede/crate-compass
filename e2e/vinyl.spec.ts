import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { waitForStored } from './persisted';

/** Dig from the first track in the list that has a key: the middle of the board is then that track. */
async function digFromAKeyedTrack(page: Page): Promise<void> {
  await page.locator('.dig-row', { has: page.locator('.dig-row-key b') }).first().click();
  await expect(page.locator('.dig-centre-title')).toBeVisible();
}

/** The edit dialog under the middle track: key, BPM and its place on a record. */
async function openEdit(page: Page): Promise<void> {
  await page.locator('.dig-edit-open').click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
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
  await expect(page.getByRole('tab', { name: 'Dig' })).toHaveAttribute('aria-selected', 'true');
});

test('pitch range setting is available next to key notation', async ({ page }) => {
  await expect(page.getByLabel('Pitch range')).toBeVisible();
  await page.getByLabel('Pitch range').selectOption('6');
  await expect(page.getByLabel('Pitch range')).toHaveValue('6');
});

test('no key lock shows the key a record lands in at a chosen pitch, and the piles follow it', async ({ page }) => {
  await digFromAKeyedTrack(page);
  const sameKey = await page.locator('.dig-pile[data-pile="same"] .dig-pile-key').innerText();

  await page.getByRole('button', { name: 'No key lock' }).click();
  await page.getByLabel('Pitch change, without key lock').fill('6');
  await expect(page.getByText(/At \+6% this lands in/)).toBeVisible();
  // About a semitone up: the pile of the same key now holds another key than the record's own.
  await expect(page.locator('.dig-pile[data-pile="same"] .dig-pile-key')).not.toHaveText(sameKey);
});

test('quick manual entry corrects a track\'s key and BPM, and marks it as entered by you', async ({ page }) => {
  await digFromAKeyedTrack(page);
  await openEdit(page);

  await page.getByLabel('Enter or correct the key').fill('3A');
  await page.getByLabel('Enter or correct the key').press('Tab');
  await page.getByLabel('Enter or correct the BPM').fill('128');
  await page.getByLabel('Enter or correct the BPM').press('Tab');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.dig-centre-key')).toHaveText('3A');
  await expect(page.locator('.dig-centre-bpm b')).toHaveText('128');
  await expect(page.locator('.dig-centre-note')).toContainText('entered by you');
});

test('a bad key entry shows an error instead of saving', async ({ page }) => {
  await digFromAKeyedTrack(page);
  const key = await page.locator('.dig-centre-key').innerText();
  await openEdit(page);

  await page.getByLabel('Enter or correct the key').fill('not a key');
  await page.getByLabel('Enter or correct the key').press('Tab');
  await expect(page.getByText('Not a key we recognise. Try 8A, Am or A minor.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.dig-centre-key')).toHaveText(key);
});

test('every card says how much pitch it needs on the fader set in the header', async ({ page }) => {
  await page.getByLabel('Pitch range').selectOption('6');
  await digFromAKeyedTrack(page);
  const feet = await page.locator('.dig-card-foot').allInnerTexts();
  expect(feet.length).toBeGreaterThan(0);
  // Each tip is a pitch inside the fader, or says plainly that the fader does not reach.
  const tips = feet.flatMap((f) => f.match(/pitch [+-]\d+(\.\d)?%|beyond \u00b16%/g) ?? []);
  expect(tips.length).toBeGreaterThan(0);
  for (const tip of tips) {
    const n = /pitch ([+-][\d.]+)%/.exec(tip);
    if (n) expect(Math.abs(Number(n[1]))).toBeLessThanOrEqual(6);
  }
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

test('the pitch range and the key notation survive a reload', async ({ page }) => {
  await page.getByLabel('Pitch range').selectOption('8');
  await page.getByLabel('Key notation').selectOption('open-key');
  await waitForStored(page, 'settings');

  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await expect(page.getByLabel('Pitch range')).toHaveValue('8');
  await expect(page.getByLabel('Key notation')).toHaveValue('open-key');
});

test('a narrower fader clamps a pitch that was set on a wider one', async ({ page }) => {
  await page.getByLabel('Pitch range').selectOption('100');
  await digFromAKeyedTrack(page);
  await page.getByRole('button', { name: 'No key lock' }).click();

  const pitch = page.getByLabel('Pitch change, without key lock');
  await pitch.fill('16');
  await expect(pitch).toHaveValue('16');

  await page.getByLabel('Pitch range').selectOption('6');
  await expect(pitch).toHaveValue('6');
});

test('no key lock names both keys when the pitch lands between them', async ({ page }) => {
  await page.getByLabel('Pitch range').selectOption('100');
  await digFromAKeyedTrack(page);
  await page.getByRole('button', { name: 'No key lock' }).click();

  // Half a semitone up: calling that one key would be a lie.
  await page.getByLabel('Pitch change, without key lock').fill('3');
  await expect(page.getByText(/At \+3% this sits between .+ and .+:/)).toBeVisible();
});

test('quick entry puts a track on a record, with a side and a position', async ({ page }) => {
  await page.getByLabel('Search title or artist').fill('Glass');
  const row = page.locator('.dig-row').first();
  const title = (await row.locator('.dig-row-title').innerText()).trim();
  await row.click();
  await openEdit(page);

  // Keyboard only: type, tab on to the next field, and the entry saves itself.
  await page.getByLabel('Side of the record').fill('C');
  await page.getByLabel('Side of the record').press('Tab');
  await page.getByLabel('Position on that side').fill('2');
  await page.getByLabel('Position on that side').press('Tab');
  await page.getByLabel('Record this track is on').fill('Crate Compass Test Pressing');
  await page.getByLabel('Record this track is on').press('Tab');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.locator('.dig-centre-note')).toContainText('side C, position 2, on Crate Compass Test Pressing');

  await page.getByRole('tab', { name: 'Records' }).click();
  const group = page.locator('.record-group', { hasText: 'Crate Compass Test Pressing' });
  await expect(group).toBeVisible();
  await expect(group.locator('tbody tr')).toContainText([title]);
});

test('a side that is not a side is refused, and nothing is saved', async ({ page }) => {
  await digFromAKeyedTrack(page);
  await openEdit(page);

  await page.getByLabel('Side of the record').fill('A1');
  await page.getByLabel('Side of the record').press('Tab');
  await expect(page.getByText('A side is one or two letters: A, B, or AA on a double.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.dig-centre')).not.toContainText('side A1');
});
