import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const fixture = (name: string): string => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));

/**
 * The counts every pile header shows, worked out by hand from tests/fixtures/dig.csv with Anchor
 * (8A, 128 BPM) in the middle and the default pitch range of 10%: in tempo is what that fader reaches.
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
  await expect(page.locator('.picker-count')).toHaveText('11 of 12');
  const pill = page.getByRole('button', { name: 'Samples 1' });
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
  await pill.click();
  await expect(page.locator('.picker-count')).toHaveText('12 of 12');
  await expect(page.getByRole('button', { name: /SNARE9/ })).toBeVisible();
});

test('the settings on the board survive a reload', async ({ page }) => {
  await importFixture(page);
  await page.locator('.dig-kinds').getByRole('button', { name: /\+2 boost/ }).click();
  await page.getByLabel('Maximum per pile').fill('4');
  await expect(page.locator('.dig-pile[data-pile="boost"]')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await expect(page.locator('.dig-kinds').getByRole('button', { name: /\+2 boost/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByLabel('Maximum per pile')).toHaveValue('4');
  await expect(page.locator('.dig-pile')).toHaveCount(4);

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('.dig-pile')).toHaveCount(5);
});

test('a pitch is typed key by key: a minus sign and a decimal comma both survive', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.getByRole('button', { name: 'No key lock' }).click();
  const field = page.getByLabel('Pitch change, without key lock');

  // Select what is there and type over it, one key at a time, the way a DJ does: no fill().
  await field.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('-3.3', { delay: 30 });
  await expect(field).toHaveValue('-3.3');
  await expect(page.locator('.dig-centre-pitch')).toContainText('-3.3%');

  await page.keyboard.press('Control+A');
  await page.keyboard.type('4,5', { delay: 30 });
  await expect(field).toHaveValue('4,5');
  await expect(page.locator('.dig-centre-pitch')).toContainText('+4.5%');

  // Leaving the field shows the number as the app reads it.
  await page.keyboard.press('Tab');
  await expect(field).toHaveValue('4.5');

  // A field emptied and left keeps the last pitch rather than falling to 0.
  await field.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await expect(field).toHaveValue('4.5');

  // The arrow keys still step it, as they did on the number field.
  await field.click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(field).toHaveValue('4.3');
});

test('a card says its tempo once, as pitch on the fader, by the pitch range in the header', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const tempoOf = (title: string) =>
    page.locator('.dig-card', { has: page.locator('.dig-card-title', { hasText: new RegExp(`^${title}$`) }) }).locator('.dig-card-tempo');

  // Anchor runs at 128: Same One at 130 needs -1.5%, Same Three at 150 needs -14.7%.
  await expect(tempoOf('Same One')).toHaveText('pitch -1.5%');
  await expect(tempoOf('Up One')).toHaveText('same tempo');
  await expect(tempoOf('Same Three')).toHaveText('beyond ±10%');
  for (const text of await page.locator('.dig-card-tempo').allInnerTexts()) {
    expect(text).toMatch(/^(same tempo|pitch [+-][\d.]+%|(half|double) time(, pitch [+-][\d.]+%)?|beyond ±\d+%|no BPM)$/);
  }
  // One rule for tempo on every screen: the Dig board has no tolerance of its own.
  await expect(page.getByLabel('BPM tolerance')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /in tempo at ±10%/ })).toBeVisible();

  await page.locator('#pitch-range').selectOption('16');
  await expect(tempoOf('Same Three')).toHaveText('pitch -14.7%');
  await expect(page.locator('.dig-pile[data-pile="same"] .dig-pile-count')).toHaveText('3 in tempo of 3');
});

test('without key lock a card warns where the pitch takes its key', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const card = (title: string) => page.locator('.dig-card', { has: page.locator('.dig-card-title', { hasText: new RegExp(`^${title}$`) }) });
  await expect(page.locator('.dig-card-shift')).toHaveCount(0);

  await page.getByRole('button', { name: 'No key lock' }).click();
  // -1.5% is a quarter of a semitone: Same One no longer sits in 8A, it sits between two keys.
  await expect(card('Same One').locator('.dig-card-shift')).toHaveText('between keys');
  // Up One needs no pitch, so its key does not move.
  await expect(card('Up One').locator('.dig-card-shift')).toHaveCount(0);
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

  test('nothing on the page is running an animation, at any step of a dig', async ({ page }) => {
    // Two frames after each step: long enough for a transition or a keyframe ring to have started.
    const running = (): Promise<number> =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(document.getAnimations().length))),
          ),
      );
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().click();
    expect(await running()).toBe(0);

    const pile = page.locator('.dig-pile[data-pile="same"]');
    await pile.locator('.dig-pile-head').click();
    await expect(page.locator('.dig-panel')).toBeVisible();
    expect(await running()).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dig-panel')).toHaveCount(0);

    await pile.locator('.dig-card.front').hover();
    await page.mouse.wheel(0, 120);
    expect(await running()).toBe(0);

    await pile.locator('.dig-card.front').click();
    await expect(page.locator('.dig-crumb')).toHaveCount(2);
    expect(await running()).toBe(0);
  });
});

for (const { file, rows } of [
  { file: 'discogs.csv', rows: 4 },
  { file: 'playlist.m3u8', rows: 4 },
  { file: 'playlist-plain.m3u', rows: 3 },
]) {
  test(`a crate without keys or tempos (${file}) still lists every record`, async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Library file').setInputFiles(fixture(file));
    await expect(page.locator('.dig-stage')).toBeVisible();
    await expect(page.locator('.picker-count')).toHaveText(`${rows} of ${rows}`);
    await expect(page.getByText('The crate is empty')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Samples/ })).toHaveCount(0);
    await expect(page.locator('.picker-row')).toHaveCount(rows);
  });
}

/** The box of every pile on the table, rounded to whole pixels. */
const pileBoxes = (page: Page): Promise<string> =>
  page.locator('.dig-pile').evaluateAll((piles) =>
    JSON.stringify(
      piles.map((p) => {
        const r = p.getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
      }),
    ),
  );

test('a pile has one size: hovering it changes nothing, and nothing fans open', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.locator('.picker-row').nth(4).click();
  await page.waitForTimeout(600);
  const before = await pileBoxes(page);
  const cardsBefore = await page.locator('.dig-card').evaluateAll((cards) =>
    cards.map((c) => c.getAttribute('style')),
  );
  for (const kind of ['down', 'same', 'up', 'relative', 'boost']) {
    const pile = page.locator(`.dig-pile[data-pile="${kind}"]`);
    await pile.locator('.dig-card.front').hover();
    await page.waitForTimeout(150);
    await pile.locator('.dig-pile-head').hover();
    await page.waitForTimeout(150);
    await expect(pile).not.toHaveClass(/fanned/);
    expect(await pileBoxes(page), kind).toBe(before);
  }
  // No card moved, no line was drawn from the middle, and the old fan's sentence is not shown.
  expect(await page.locator('.dig-card').evaluateAll((cards) => cards.map((c) => c.getAttribute('style')))).toEqual(cardsBefore);
  await expect(page.locator('.dig-line, .dig-lines, .dig-deeper')).toHaveCount(0);
  await expect(page.locator('.dig-pile-why')).toHaveCount(0);
});

test('keyboard focus on a pile does not open it, and the arrow keys flip in place', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const pile = page.locator('.dig-pile[data-pile="same"]');
  const before = await pileBoxes(page);
  await page.keyboard.press('Tab');
  await pile.focus();
  await expect(pile).not.toHaveClass(/fanned/);
  await expect(page.locator('.dig-panel')).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(500);
  expect(await pileBoxes(page)).toBe(before);
  await expect(pile.locator('.dig-pile-pos')).toHaveText('2 / 3');
  await page.keyboard.press('ArrowUp');
  await expect(pile.locator('.dig-pile-pos')).toHaveText('1 / 3');
});

test('the counter on a pile says which card is in front and follows the flips', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const pile = page.locator('.dig-pile[data-pile="same"]');
  await expect(pile.locator('.dig-pile-pos')).toHaveText('1 / 3');
  await pile.focus();
  const titles: string[] = [await pile.locator('.dig-card.front .dig-card-title').innerText()];
  for (const n of [2, 3, 1]) {
    await page.keyboard.press('ArrowDown');
    await expect(pile.locator('.dig-pile-pos')).toHaveText(`${n} / 3`);
    titles.push(await pile.locator('.dig-card.front .dig-card-title').innerText());
  }
  // Three cards, one flip each: the fourth flip is the first card again.
  expect(titles[3]).toBe(titles[0]);
  expect(new Set(titles).size).toBe(3);
  // A pile with one card has nothing to count past.
  await expect(page.locator('.dig-pile[data-pile="up"] .dig-pile-pos')).toHaveText('1 / 1');
});

test('only the front card takes a click: the edges of the ones behind it do not', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const behind = await page.locator('.dig-pile[data-pile="same"] .dig-card:not(.front)').evaluateAll((cards) =>
    cards.map((c) => getComputedStyle(c).pointerEvents),
  );
  expect(behind.length).toBeGreaterThan(0);
  expect(new Set(behind)).toEqual(new Set(['none']));
  await expect(page.locator('.dig-pile[data-pile="same"] .dig-card.front')).toHaveCSS('pointer-events', 'auto');
});

test('the header opens the whole pile as a list, past the cap, with the rows of the track list', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.getByLabel('Maximum per pile').fill('2');
  const pile = page.locator('.dig-pile[data-pile="same"]');
  await expect(pile.locator('.dig-pile-pos')).toHaveText('1 / 2');
  await expect(pile.locator('.dig-pile-head')).toContainText('all 3');

  await pile.locator('.dig-pile-head').click();
  const panel = page.locator('.dig-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('data-pile', 'same');
  // All three, though the table holds two: in tempo first, the same rows as the list on the left.
  await expect(panel.locator('.picker-row')).toHaveCount(3);
  await expect(panel.locator('.picker-row-title').first()).toContainText('Same One');
  await expect(panel.locator('.picker-row .kg').first()).toBeVisible();
  await expect(panel.locator('.picker-row-note').first()).toHaveText(/pitch -1\.5%|same tempo/);
  await expect(panel.locator('.picker-row-note').last()).toHaveText('beyond ±10%');
  await expect(page.locator('.dig-pile-head[aria-expanded="true"]')).toHaveCount(1);

  // A press on a counter is a press outside the panel, so it closes it; opened again, the list is
  // narrowed the way the table is.
  await page.getByRole('button', { name: /in tempo/ }).first().click();
  await expect(panel).toHaveCount(0);
  await pile.locator('.dig-pile-head').click();
  await expect(page.locator('.dig-panel .picker-row')).toHaveCount(2);
});

test('a click on a row of the panel makes it the new middle, and closes the panel', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.locator('.dig-pile[data-pile="same"] .dig-pile-head').click();
  const row = page.locator('.dig-panel .picker-row').nth(1);
  const title = await row.locator('.picker-row-title').evaluate((el) => el.childNodes[0]?.textContent ?? '');
  await row.click();
  await expect(page.locator('.dig-centre-title')).toHaveText(title.trim());
  await expect(page.locator('.dig-panel')).toHaveCount(0);
  await expect(page.locator('.dig-crumb')).toHaveCount(2);
});

test('the front card still makes a new middle, with the panel open or not', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.locator('.dig-pile[data-pile="down"] .dig-pile-head').click();
  const next = await page.locator('.dig-pile[data-pile="up"] .dig-card.front .dig-card-title').innerText();
  await page.locator('.dig-pile[data-pile="up"] .dig-card.front').click();
  await expect(page.locator('.dig-centre-title')).toHaveText(next);
  await expect(page.locator('.dig-panel')).toHaveCount(0);
});

test('one panel at a time, and Esc, the close button and a press outside all close it', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const head = (kind: string) => page.locator(`.dig-pile[data-pile="${kind}"] .dig-pile-head`);

  await head('same').click();
  await head('down').click();
  await expect(page.locator('.dig-panel')).toHaveCount(1);
  await expect(page.locator('.dig-panel')).toHaveAttribute('data-pile', 'down');

  // The same header again closes it.
  await head('down').click();
  await expect(page.locator('.dig-panel')).toHaveCount(0);

  await head('down').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.dig-panel')).toHaveCount(0);
  await expect(head('down')).toBeFocused();

  await head('up').click();
  await page.getByRole('button', { name: 'Close the list' }).click();
  await expect(page.locator('.dig-panel')).toHaveCount(0);

  await head('boost').click();
  await page.locator('.dig-counters').click({ position: { x: 4, y: 4 } });
  await expect(page.locator('.dig-panel')).toHaveCount(0);
});

test('Enter on the header opens the list and does not dig into the front card', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.locator('.dig-pile[data-pile="same"] .dig-pile-head').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.dig-panel')).toBeVisible();
  await expect(page.locator('.dig-centre-title')).toHaveText('Anchor');
});

test('twenty small wheel events over a pile flip at most one card, and one notch flips exactly one', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const pile = page.locator('.dig-pile[data-pile="same"]');
  const box = (await pile.locator('.dig-card.front').boundingBox()) as { x: number; y: number; width: number; height: number };
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await pileBoxes(page);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 4);
  await page.waitForTimeout(500);
  await expect(pile.locator('.dig-pile-pos')).toHaveText('1 / 3');
  await page.mouse.wheel(0, 100);
  await expect(pile.locator('.dig-pile-pos')).toHaveText('2 / 3');
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, 100);
  await expect(pile.locator('.dig-pile-pos')).toHaveText('3 / 3');
  expect(await pileBoxes(page)).toBe(before);
});

/**
 * Dig always fits the window it is in: the table is a grid that takes the height that is left, the
 * first-run tip is an overlay and takes no row, and the page does not scroll. With the tip open and
 * closed, with a pile's list open, and with the legend open.
 */
for (const [width, height] of [
  [1920, 950],
  [1920, 1080],
  [1366, 768],
  [1440, 900],
] as const) {
  test(`Dig fits ${width}x${height} without a scroll, with the tip open and closed`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the demo library' }).click();
    await page.locator('.picker-row').nth(4).click();
    await expect(page.locator('.dig-tip')).toBeVisible();
    const overflow = (): Promise<number> => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    expect(await overflow(), 'tip open').toBeLessThanOrEqual(0);

    // The tip lies over the table: it takes no row of the layout.
    await page.waitForTimeout(400);
    const tip = (await page.locator('.dig-tip').boundingBox()) as { y: number; height: number };
    const stage = (await page.locator('.dig-stage').boundingBox()) as { y: number; height: number };
    expect(tip.y).toBeGreaterThanOrEqual(stage.y);
    expect(tip.y + tip.height).toBeLessThanOrEqual(stage.y + stage.height + 1);

    // Every pile is wholly on screen.
    for (const p of await pilesInView(page)) {
      expect(p.top, `${p.kind} top`).toBeGreaterThanOrEqual(0);
      expect(p.bottom, `${p.kind} bottom`).toBeLessThanOrEqual(height);
    }

    await page.getByRole('button', { name: 'Hide the tips' }).click();
    await expect(page.locator('.dig-tip')).toHaveCount(0);
    expect(await overflow(), 'tip closed').toBeLessThanOrEqual(0);

    await page.locator('.dig-pile[data-pile="same"] .dig-pile-head').click();
    await expect(page.locator('.dig-panel')).toBeVisible();
    expect(await overflow(), 'list open').toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Legend', exact: true }).click();
    await expect(page.locator('.legend-card')).toBeVisible();
    expect(await overflow(), 'legend open').toBeLessThanOrEqual(0);
  });
}

/** Where the head and the front card of every pile sit, against the viewport, with no scroll. */
async function pilesInView(page: Page): Promise<{ kind: string; top: number; bottom: number }[]> {
  return page.locator('.dig-pile').evaluateAll((piles) =>
    piles.map((p) => {
      const head = (p.querySelector('.dig-pile-head') as HTMLElement).getBoundingClientRect();
      const front = (p.querySelector('.dig-card.front .dig-card-in') as HTMLElement).getBoundingClientRect();
      return { kind: (p as HTMLElement).dataset.pile ?? '', top: Math.min(head.top, front.top), bottom: Math.max(head.bottom, front.bottom) };
    }),
  );
}

test('the table shrinks with a low window instead of pushing the page, down to its own floor', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 700 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.locator('.picker-row').nth(4).click();
  const tall = await page.locator('.dig-card.front').first().evaluate((c) => c.getBoundingClientRect().height);
  await page.setViewportSize({ width: 1366, height: 1100 });
  await page.waitForTimeout(200);
  const taller = await page.locator('.dig-card.front').first().evaluate((c) => c.getBoundingClientRect().height);
  // The cards take the height there is: never less than 60px, never more than 84px.
  expect(tall).toBeGreaterThanOrEqual(60);
  expect(taller).toBeLessThanOrEqual(84);
  expect(taller).toBeGreaterThanOrEqual(tall);
});

test('the mark in every kind pill stays inside its circle', async ({ page }) => {
  await importFixture(page);
  const spills = await page.locator('.pill.kind .kind-mark').evaluateAll((marks) =>
    marks
      .map((m) => {
        const circle = m.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(m);
        const text = range.getBoundingClientRect();
        return { tag: m.textContent, spill: Math.max(circle.left - text.left, text.right - circle.right) };
      })
      .filter((m) => m.spill > 0.5),
  );
  expect(spills).toEqual([]);
  // And the way the mark gets its size leaves every other pill's outline alone.
  const reset = await page.getByRole('button', { name: 'Reset' }).evaluate((b) => {
    const s = getComputedStyle(b);
    return { line: s.borderTopColor, ink: s.color, width: s.borderTopWidth };
  });
  expect(reset.width).toBe('1px');
  expect(reset.line).toBe(reset.ink);
});

test('the first-run tips come one at a time over the table, and "?" brings them back', async ({ page }) => {
  await importFixture(page);
  await expect(page.locator('.dig-tip')).toHaveCount(1);
  await expect(page.locator('.dig-tip-n')).toHaveText('1 / 3');
  // The tip lies over the table: the page layout has no tip row.
  await expect(page.locator('.dig-hints, .dig-hint')).toHaveCount(0);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.locator('.dig-pile[data-pile="up"] .dig-card.front').click();
  await expect(page.locator('.dig-crumb')).toHaveCount(2);

  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByRole('tab', { name: 'Dig' }).click();
  await expect(page.locator('.dig-crumb')).toHaveCount(2);
  await expect(page.locator('.dig-centre-title')).toHaveText('Up One');

  // Hidden for good, then one tap on "?" shows tip 1 of 3 again, and Next walks through them.
  await page.getByRole('button', { name: 'Hide the tips' }).click();
  await expect(page.locator('.dig-tip')).toHaveCount(0);
  const help = page.getByRole('button', { name: /Show the three hints/ });
  await help.click();
  await expect(page.locator('.dig-tip')).toHaveCount(1);
  await expect(page.locator('.dig-tip-n')).toHaveText('1 / 3');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.dig-tip-n')).toHaveText('2 / 3');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.dig-tip-n')).toHaveText('3 / 3');
  await expect(page.getByRole('button', { name: 'Next' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Hide the tips' }).click();
  await expect(page.locator('.dig-tip')).toHaveCount(0);
});

test('tips hidden for good stay hidden after a reload', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: 'Hide the tips' }).click();
  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await expect(page.locator('.dig-tip')).toHaveCount(0);
});

test.describe('on a phone, with a finger', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  async function tapCentreOf(page: Page, selector: string): Promise<void> {
    const box = await page.locator(selector).first().boundingBox();
    if (!box) throw new Error(`nothing to tap at ${selector}`);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  }

  test('a tap on a row brings the new middle into view', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().tap();
    await expect(page.locator('.dig-centre-title')).toHaveText('Anchor');
    await expect(page.locator('.dig-centre-title')).toBeInViewport();
  });

  test('a tap on the front card digs into that card, not the one behind it', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().tap();
    const front = await page.locator('.dig-pile .dig-card.front .dig-card-title').innerText();
    await page.locator('.dig-pile .dig-card.front').scrollIntoViewIfNeeded();
    await tapCentreOf(page, '.dig-pile .dig-card.front');
    await expect(page.locator('.dig-centre-title')).toHaveText(front);
  });

  test('a tap on the header opens the pile as a sheet from the bottom, and a tap outside closes it', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().tap();
    const pile = page.locator('.dig-pile').first();
    await pile.locator('.dig-pile-head').scrollIntoViewIfNeeded();
    await tapCentreOf(page, '.dig-pile .dig-pile-head');
    const sheet = page.locator('.dig-panel');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    const box = (await sheet.boundingBox()) as { x: number; y: number; width: number; height: number };
    // A sheet from the bottom: the full width of the phone, its lower edge on the bottom of the screen.
    expect(box.x).toBe(0);
    expect(box.width).toBe(390);
    expect(Math.round(box.y + box.height)).toBe(844);
    // Every control in it is a thumb's size.
    for (const target of ['.dig-panel-close', '.dig-panel .picker-row']) {
      const size = (await page.locator(target).first().boundingBox()) as { width: number; height: number };
      expect(size.height, target).toBeGreaterThanOrEqual(44);
    }
    await page.touchscreen.tap(195, 40);
    await expect(sheet).toHaveCount(0);
  });

  test('a row of the sheet becomes the new middle', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().tap();
    await page.locator('.dig-pile .dig-pile-head').first().tap();
    const row = page.locator('.dig-panel .picker-row').first();
    const title = await row.locator('.picker-row-title').evaluate((el) => el.childNodes[0]?.textContent ?? '');
    await row.tap();
    await expect(page.locator('.dig-centre-title')).toHaveText(title.trim());
    await expect(page.locator('.dig-panel')).toHaveCount(0);
  });

  test('every control a thumb can reach is at least 44px in both directions, on every tab', async ({ page }) => {
    const tooSmall = (): Promise<string[]> =>
      page.evaluate(() =>
        [...document.querySelectorAll('button, summary, select, input, a')]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
          })
          .map((e) => `${e.tagName.toLowerCase()} "${(e.textContent ?? '').trim().slice(0, 24)}"`),
      );
    // The demo library: it has records, duplicates and half-tempo tracks, so every tab is full.
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the demo library' }).tap();
    await page.locator('.picker-row').nth(4).tap();
    await page.getByRole('button', { name: 'Settings' }).tap();
    expect(await tooSmall()).toEqual([]);
    await page.locator('.dig-edit-open').tap();
    expect(await tooSmall()).toEqual([]);
    await page.getByRole('button', { name: 'Done' }).tap();
    for (const tab of ['Library', 'Records', 'Key wheel', 'Set builder', 'Report']) {
      await page.getByRole('tab', { name: tab }).tap();
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      expect(await tooSmall(), tab).toEqual([]);
    }
  });

  test('the hints speak of tapping and dragging, not of hover or arrow keys', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Show the three hints/ }).tap();
    let text = '';
    for (let i = 0; i < 3; i++) {
      text += `${await page.locator('.dig-tip').innerText()}\n`;
      if (i < 2) await page.getByRole('button', { name: 'Next' }).tap();
    }
    text = text.toLowerCase();
    expect(text).toContain('tap');
    expect(text).not.toContain('hover');
    expect(text).not.toContain('arrow');
    expect(text).not.toContain('backspace');
    expect(text).not.toContain('fan');
  });
});
