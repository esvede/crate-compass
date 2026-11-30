import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const fixture = (name: string): string => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));

/**
 * The counts every column head shows, worked out by hand from tests/fixtures/dig.csv with Anchor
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
  { kind: 'down', count: '1 in tempo of 2' },
  { kind: 'same', count: '2 in tempo of 3' },
  { kind: 'up', count: '1 in tempo of 1' },
  { kind: 'boost', count: '2 in tempo of 2' },
  { kind: 'relative', count: '1 in tempo of 1' },
];

const ORDER = ['down', 'same', 'up', 'boost', 'relative'];

async function importFixture(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Library file').setInputFiles(fixture('dig.csv'));
  await page.getByRole('button', { name: /Import 12 rows/ }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
}

async function openDemo(page: Page, size?: { width: number; height: number }, count?: number): Promise<void> {
  if (size) await page.setViewportSize(size);
  await page.goto(count === undefined ? '/' : `/?demoCount=${count}`);
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
}

const column = (page: Page, kind: string) => page.locator(`.dig-col[data-pile="${kind}"]`);
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

test('lands on the Dig screen after an import', async ({ page }) => {
  await importFixture(page);
  await expect(page.getByRole('tab', { name: 'Dig' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Pick any track in the list')).toBeVisible();
});

test('a click on a track fills the five columns with the counts of its jumps', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();

  await expect(page.locator('.dig-now-title')).toHaveText('Anchor');
  for (const { kind, count } of EXPECTED) {
    await expect(column(page, kind).locator('.dig-col-count')).toHaveText(count);
  }
  await expect(page.locator('.dig-counter').first()).toContainText('9');
  await expect(page.locator('.dig-counter').nth(1)).toContainText('7');
  await expect(page.locator('.dig-counter').nth(2)).toContainText('2');

  const onTheTable = await page.locator('.dig-card-title').allInnerTexts();
  expect(onTheTable).not.toContain('Far One');
  expect(onTheTable).not.toContain('SNARE9');
  expect(onTheTable).not.toContain('Anchor');
});

test('the slim bar says the key, title, artist, BPM and genre on one line, with the edit link', async ({ page }) => {
  await openDemo(page);
  await page.locator('.picker-row').nth(2).click();
  const bar = page.locator('.dig-now');
  await expect(bar.locator('.dig-now-key .kg')).toBeVisible();
  await expect(bar.locator('.dig-now-key')).toHaveCSS('font-size', '32px');
  for (const part of ['.dig-now-key', '.dig-now-title', '.dig-now-artist', '.dig-now-bpm', '.dig-now-genre', '.dig-edit-open']) {
    await expect(bar.locator(part), part).toBeVisible();
  }
  // One line: every part sits on the same row.
  const spread = await bar.evaluate((el) => {
    const parts = ['.dig-now-key', '.dig-now-title', '.dig-now-artist', '.dig-now-bpm', '.dig-now-genre', '.dig-edit-open'];
    const centres = parts.map((p) => {
      const r = (el.querySelector(p) as HTMLElement).getBoundingClientRect();
      return r.top + r.height / 2;
    });
    return Math.max(...centres) - Math.min(...centres);
  });
  expect(spread).toBeLessThan(10);
  // Slim: the whole bar is a line or two high, not the big middle it replaced.
  expect((await bar.boundingBox())?.height ?? 999).toBeLessThan(64);
  await expect(bar.getByRole('button', { name: 'Edit key and BPM' })).toBeVisible();
});

test('the five columns stand side by side in the order of the wheel, every card on screen at once', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const kinds = await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => (c as HTMLElement).dataset.pile));
  expect(kinds).toEqual(ORDER);
  const lefts = await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().left)));
  expect([...lefts].sort((a, b) => a - b)).toEqual(lefts);
  expect(new Set(lefts).size).toBe(5);

  // The head: mark, name, target key and the counter, in the colour of the jump.
  const head = column(page, 'boost').locator('.dig-col-head');
  await expect(head.locator('.dig-col-mark')).toHaveText('+2');
  await expect(head.locator('.dig-col-name')).toHaveText('+2 boost');
  await expect(head.locator('.dig-col-key')).toHaveText('10A');
  await expect(head.locator('.dig-col-count')).toHaveText('2 in tempo of 2');
  // The sentence of the jump is in the tooltip of the head, and in the legend.
  await expect(head).toHaveAttribute('title', 'Two steps up: lifts the energy without a clash.');

  // Every card of every column is in the viewport: no front, no back, nothing to flip.
  const all = page.locator('.dig-card');
  await expect(all).toHaveCount(9);
  for (const card of await all.all()) await expect(card).toBeInViewport();
  await expect(page.locator('.dig-pile, .dig-pile-pos, .dig-panel, .dig-card.front, .dig-pile-all')).toHaveCount(0);
});

test('inside a column the cards in tempo come first, by the smallest pitch, and the ones off tempo last with a dashed edge', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const same = column(page, 'same');
  // Anchor runs at 128: Same One needs -1.5%, Same Two +1.6%, Same Three (150) is out of reach.
  await expect(same.locator('.dig-card-title')).toHaveText(['Same One', 'Same Two', 'Same Three']);
  const styles = await same.locator('.dig-card').evaluateAll((cards) => cards.map((c) => getComputedStyle(c).borderTopStyle));
  expect(styles).toEqual(['solid', 'solid', 'dashed']);
  await expect(same.locator('.dig-card').last()).toHaveClass(/off-tempo/);
  await expect(same.locator('.dig-card-tempo').last()).toHaveText('beyond ±10%');
});

test('a card has the title, artist, BPM and the tempo label, and the dot for the ones not met yet stays', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const card = column(page, 'same').locator('.dig-card').first();
  await expect(card.locator('.dig-card-title')).toHaveText('Same One');
  await expect(card.locator('.dig-card-artist')).toHaveText('Holt Verra');
  await expect(card.locator('.dig-card-bpm')).toHaveText('130 BPM');
  await expect(card.locator('.dig-card-tempo')).toHaveText('pitch -1.5%');
  await expect(card).toHaveClass(/unseen/);
  const dot = await card.evaluate((el) => getComputedStyle(el, '::after').content);
  expect(dot).toBe('""');
  // A card that was dug into is met: its dot is gone once it is on the table again.
  await card.click();
  await page.getByRole('button', { name: /^Back/ }).click();
  await expect(page.locator('.dig-now-title')).toHaveText('Anchor');
  await expect(column(page, 'same').locator('.dig-card', { hasText: 'Same One' })).not.toHaveClass(/unseen/);
});

test('a click on a card in each column makes it the selected track, and the trail grows', async ({ page }) => {
  await importFixture(page);
  for (const kind of ORDER) {
    // A track from the list starts a new trail each time.
    await page.getByRole('button', { name: /^Anchor/ }).first().click();
    await expect(page.locator('.dig-now-title')).toHaveText('Anchor');
    await expect(page.locator('.dig-crumb')).toHaveCount(1);
    const target = column(page, kind).locator('.dig-card').first();
    const title = await target.locator('.dig-card-title').innerText();
    await target.click();
    await expect(page.locator('.dig-now-title'), kind).toHaveText(title);
    await expect(page.locator('.dig-crumb'), kind).toHaveCount(2);
    await expect(page.locator('.dig-crumb.here'), kind).toContainText(title);
  }
});

test('the arrow keys move between the cards and the columns, and Enter selects', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  // Only one card is in the tab order: the first of the table.
  expect(await page.locator('.dig-card[tabindex="0"]').count()).toBe(1);
  await expect(column(page, 'down').locator('.dig-card').first()).toHaveAttribute('tabindex', '0');
  await column(page, 'down').locator('.dig-card').first().focus();

  const focused = (): Promise<string> =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return `${el?.closest('.dig-col')?.getAttribute('data-pile')}:${el?.querySelector('.dig-card-title')?.textContent}`;
    });
  expect(await focused()).toBe('down:Down One');
  await page.keyboard.press('ArrowDown');
  expect(await focused()).toBe('down:Down Two');
  // At the end of a column the arrow stays put.
  await page.keyboard.press('ArrowDown');
  expect(await focused()).toBe('down:Down Two');
  await page.keyboard.press('ArrowUp');
  expect(await focused()).toBe('down:Down One');
  // Across: the next column that has cards, on the same row where it can.
  await page.keyboard.press('ArrowRight');
  expect(await focused()).toBe('same:Same One');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  // Up One is the only card of the up column: the row clamps to it.
  expect(await focused()).toBe('up:Up One');
  await page.keyboard.press('ArrowLeft');
  expect(await focused()).toBe('same:Same One');
  await page.keyboard.press('End');
  expect(await focused()).toBe('same:Same Three');
  await page.keyboard.press('Home');
  expect(await focused()).toBe('same:Same One');
  // The roving stop follows the focus.
  await expect(column(page, 'same').locator('.dig-card').first()).toHaveAttribute('tabindex', '0');
  expect(await page.locator('.dig-card[tabindex="0"]').count()).toBe(1);

  await page.keyboard.press('Enter');
  await expect(page.locator('.dig-now-title')).toHaveText('Same One');
  await expect(page.locator('.dig-crumb')).toHaveCount(2);
  // The focus stays on the board, so the keyboard can carry on.
  await expect(page.locator('.dig-card:focus')).toHaveCount(1);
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

test('"per column" starts at 10, caps every column, and keeps "all" possible', async ({ page }) => {
  await openDemo(page, { width: 1920, height: 950 });
  await page.locator('.picker-row').nth(2).click();
  const slider = page.getByLabel('Maximum per column');
  await expect(slider).toHaveValue('10');
  await expect(page.locator('.dig-slider b')).toHaveText('10');
  await expect(page.getByText('per column')).toBeVisible();
  const counts = await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => c.querySelectorAll('.dig-card').length));
  for (const n of counts) expect(n).toBeLessThanOrEqual(10);
  // The head still counts every track of the column, and a note says how many the cap left off.
  const total = await column(page, 'down').locator('.dig-col-count').innerText();
  const of = Number(/of ([\d,]+)/.exec(total)?.[1]?.replace(',', ''));
  expect(of).toBeGreaterThan(10);
  await expect(column(page, 'down').locator('.dig-col-more')).toHaveText(`+${of - 10} more`);

  await slider.fill('20');
  await expect(page.locator('.dig-slider b')).toHaveText('all');
  await expect(column(page, 'down').locator('.dig-card')).toHaveCount(of);
  await expect(column(page, 'down').locator('.dig-col-more')).toHaveCount(0);
});

test('the settings on the board survive a reload', async ({ page }) => {
  await importFixture(page);
  await page.locator('.dig-kinds').getByRole('button', { name: /\+2 boost/ }).click();
  await page.getByLabel('Maximum per column').fill('4');
  await expect(column(page, 'boost')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await expect(page.locator('.dig-kinds').getByRole('button', { name: /\+2 boost/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByLabel('Maximum per column')).toHaveValue('4');
  await expect(page.locator('.dig-col')).toHaveCount(4);

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('.dig-col')).toHaveCount(5);
  await expect(page.getByLabel('Maximum per column')).toHaveValue('10');
});

test('switching a kind pill off hides its column, and the others widen', async ({ page }) => {
  await openDemo(page, { width: 1920, height: 950 });
  await page.locator('.picker-row').nth(2).click();
  const widths = async (): Promise<number[]> =>
    page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().width)));
  const five = await widths();
  expect(five).toHaveLength(5);
  // The pills stand in the order of the columns.
  await expect(page.locator('.dig-kinds .pill.kind .kind-mark')).toHaveText(['-1', '=', '+1', '+2', 'rel']);

  await page.locator('.dig-kinds').getByRole('button', { name: /Relative/ }).click();
  await expect(page.locator('.dig-col')).toHaveCount(4);
  await expect(column(page, 'relative')).toHaveCount(0);
  const four = await widths();
  expect(four[0]).toBeGreaterThan(five[0] as number);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.locator('.dig-kinds').getByRole('button', { name: /Relative/ }).click();
  await expect(page.locator('.dig-col')).toHaveCount(5);
  expect(await widths()).toEqual(five);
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
  await expect(column(page, 'same').locator('.dig-col-count')).toHaveText('3 in tempo of 3');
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

test('a counter narrows the board to what is in tempo', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.getByRole('button', { name: /in tempo/ }).first().click();
  await expect(column(page, 'same').locator('.dig-card')).toHaveCount(2);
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
    await expect(page.locator('.dig-now-title')).toHaveText('Anchor');

    const next = await column(page, 'same').locator('.dig-card-title').first().innerText();
    await column(page, 'same').locator('.dig-card').first().click();
    await expect(page.locator('.dig-now-title')).toHaveText(next);
    // No card ever takes off towards the bar, and nothing is left flying over the page.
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

    await column(page, 'same').locator('.dig-card').first().hover();
    await page.mouse.wheel(0, 120);
    expect(await running()).toBe(0);

    await column(page, 'same').locator('.dig-card').first().click();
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

/** The box of every card on the board, rounded to whole pixels. */
const cardBoxes = (page: Page): Promise<string> =>
  page.locator('.dig-card').evaluateAll((cards) =>
    JSON.stringify(
      cards.map((p) => {
        const r = p.getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.width), Math.round(r.height)];
      }),
    ),
  );

test('a hovered card lifts a little and lights its column colour, and nothing else moves', async ({ page }) => {
  await openDemo(page, { width: 1440, height: 900 });
  await page.locator('.picker-row').nth(4).click();
  await page.waitForTimeout(600);
  const before = await cardBoxes(page);
  const columnsBefore = await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().width)));
  const card = column(page, 'up').locator('.dig-card').nth(1);
  const rest = await card.evaluate((el) => getComputedStyle(el).boxShadow);
  await card.hover();
  await page.waitForTimeout(350);
  const lifted = await card.evaluate((el) => {
    const s = getComputedStyle(el);
    return { transform: s.transform, shadow: s.boxShadow, border: s.borderTopColor };
  });
  // matrix(1, 0, 0, 1, 0, -2): two pixels up and nothing else.
  expect(lifted.transform).toMatch(/matrix\(1, 0, 0, 1, 0, -2\)/);
  expect(lifted.shadow).not.toBe(rest);
  // The edge takes the colour of the column, not the neutral edge it rests in.
  const kindColour = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--kind-up)';
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  expect(lifted.border).toBe(kindColour);
  // The boxes the layout gave are the same: the lift is a transform, not a move.
  expect(await cardBoxes(page)).toBe(before);
  expect(await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().width)))).toEqual(columnsBefore);
});

test('a column with more cards than fit scrolls inside itself with the wheel, and the page does not', async ({ page }) => {
  await openDemo(page, { width: 1920, height: 950 }, 3000);
  await page.locator('.picker-row').nth(2).click();
  await page.getByLabel('Maximum per column').fill('20');
  const counts = await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => c.querySelectorAll('.dig-card').length));
  const biggest = Math.max(...counts);
  expect(biggest).toBeGreaterThanOrEqual(90);
  const kind = (await page.locator('.dig-col').nth(counts.indexOf(biggest)).getAttribute('data-pile')) as string;
  const cards = column(page, kind).locator('.dig-col-cards');
  const metrics = await cards.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight, top: el.scrollTop }));
  expect(metrics.scroll).toBeGreaterThan(metrics.client * 3);
  expect(metrics.top).toBe(0);

  const box = (await column(page, kind).locator('.dig-card').first().boundingBox()) as { x: number; y: number; width: number; height: number };
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => cards.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // A thin scrollbar in the colours of the page, not the default arrows.
  expect(await cards.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe('thin');
  // The other columns did not move with it.
  const others = await page
    .locator('.dig-col .dig-col-cards')
    .evaluateAll((lists, skip) => lists.filter((l) => (l.parentElement as HTMLElement).dataset.pile !== skip).map((l) => l.scrollTop), kind);
  expect(others.every((t) => t === 0)).toBe(true);

  // A click on a card far down the column still digs, and the new columns start at the top.
  const far = column(page, kind).locator('.dig-card').nth(60);
  await far.scrollIntoViewIfNeeded();
  const title = await far.locator('.dig-card-title').innerText();
  await far.click();
  await expect(page.locator('.dig-now-title')).toHaveText(title);
  await expect.poll(() => cards.evaluate((el) => el.scrollTop)).toBe(0);
});

/**
 * Dig always fits the window it is in: the columns take the height that is left, the first-run tip is
 * an overlay and takes no row, and the page does not scroll. With the tip open and closed, and with
 * the legend open.
 */
for (const [width, height] of [
  [1920, 950],
  [1920, 1080],
  [1366, 768],
  [1440, 900],
] as const) {
  test(`Dig fits ${width}x${height} without a scroll, with the tip open and closed`, async ({ page }) => {
    await openDemo(page, { width, height });
    await page.locator('.picker-row').nth(4).click();
    await expect(page.locator('.dig-tip')).toBeVisible();
    expect(await overflow(page), 'tip open').toBeLessThanOrEqual(0);

    // The tip lies over the columns: it takes no row of the layout.
    await page.waitForTimeout(400);
    const tip = (await page.locator('.dig-tip').boundingBox()) as { y: number; height: number };
    const body = (await page.locator('.dig-body').boundingBox()) as { y: number; height: number };
    expect(tip.y).toBeGreaterThanOrEqual(body.y);
    expect(tip.y + tip.height).toBeLessThanOrEqual(body.y + body.height + 1);

    // Every head is on screen, and the columns end inside the window.
    for (const box of await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => c.getBoundingClientRect().toJSON()))) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(height);
    }

    await page.getByRole('button', { name: 'Hide the tips' }).click();
    await expect(page.locator('.dig-tip')).toHaveCount(0);
    expect(await overflow(page), 'tip closed').toBeLessThanOrEqual(0);

    await page.getByRole('button', { name: 'Legend', exact: true }).click();
    await expect(page.locator('.legend-card')).toBeVisible();
    expect(await overflow(page), 'legend open').toBeLessThanOrEqual(0);
  });
}

test('at 1366 the five columns are about 190 to 200px wide, long titles are cut with an ellipsis and short labels never wrap', async ({ page }) => {
  await openDemo(page, { width: 1366, height: 768 });
  await page.locator('.picker-row').nth(4).click();
  const widths = await page.locator('.dig-col').evaluateAll((cols) => cols.map((c) => c.getBoundingClientRect().width));
  for (const w of widths) {
    expect(w).toBeGreaterThan(180);
    expect(w).toBeLessThan(215);
  }
  // Titles stay on one line and are cut where they do not fit.
  const titles = await page.locator('.dig-card-title').evaluateAll((els) =>
    els.map((el) => ({
      lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight || '16')),
      cut: getComputedStyle(el).textOverflow,
    })),
  );
  expect(titles.length).toBeGreaterThan(5);
  for (const t of titles) {
    expect(t.lines).toBeLessThanOrEqual(1);
    expect(t.cut).toBe('ellipsis');
  }
  // Short labels do not break in the middle: the head, the BPM and the tempo label are one line each.
  for (const selector of ['.dig-col-name', '.dig-col-key', '.dig-col-count', '.dig-card-bpm', '.dig-card-tempo']) {
    const tall = await page.locator(selector).evaluateAll(
      (els) => els.filter((el) => el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight || '16') * 1.5).length,
    );
    expect(tall, selector).toBe(0);
  }
  // Nothing in a column is wider than the column.
  const spill = await page.locator('.dig-col').evaluateAll(
    (cols) =>
      cols.filter((c) => {
        const list = c.querySelector('.dig-col-cards') as HTMLElement;
        return c.scrollWidth > c.clientWidth + 1 || list.scrollWidth > list.clientWidth + 1;
      }).length,
  );
  expect(spill).toBe(0);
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

test('the first-run tips come one at a time over the columns, and "?" brings them back', async ({ page }) => {
  await importFixture(page);
  await expect(page.locator('.dig-tip')).toHaveCount(1);
  await expect(page.locator('.dig-tip-n')).toHaveText('1 / 3');
  // The tip lies over the columns: the page layout has no tip row.
  await expect(page.locator('.dig-hints, .dig-hint')).toHaveCount(0);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await column(page, 'up').locator('.dig-card').first().click();
  await expect(page.locator('.dig-crumb')).toHaveCount(2);

  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByRole('tab', { name: 'Dig' }).click();
  await expect(page.locator('.dig-crumb')).toHaveCount(2);
  await expect(page.locator('.dig-now-title')).toHaveText('Up One');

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

test('the tips and the legend speak of columns, and nothing of flipping, piles or fans', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Show the three hints/ }).click();
  let text = '';
  for (let i = 0; i < 3; i++) {
    text += `${await page.locator('.dig-tip').innerText()}\n`;
    if (i < 2) await page.getByRole('button', { name: 'Next' }).click();
  }
  await page.getByRole('button', { name: 'Hide the tips' }).click();
  await page.getByRole('button', { name: 'Legend', exact: true }).click();
  text += await page.locator('.legend-card').innerText();
  expect(text.toLowerCase()).toContain('column');
  expect(text).not.toMatch(/flip|pile|\bfan\b|fanned|\bbin\b/i);
  expect(text).not.toMatch(/[–—]/);
});

test('tips hidden for good stay hidden after a reload', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: 'Hide the tips' }).click();
  await page.reload();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await expect(page.locator('.dig-tip')).toHaveCount(0);
});

test('a column head names the jump in its tooltip', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const sentences: Record<string, string> = {
    down: 'One step counter-clockwise: smooth, a touch darker.',
    same: 'Same key: locks straight in, nothing clashes.',
    up: 'One step clockwise: smooth, a touch brighter.',
    boost: 'Two steps up: lifts the energy without a clash.',
    relative: 'Minor to its major: same notes, lighter mood.',
  };
  for (const [kind, sentence] of Object.entries(sentences)) {
    await expect(column(page, kind).locator('.dig-col-head')).toHaveAttribute('title', sentence);
  }
});

test.describe('on a phone, with a finger', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('one column at a time: the pills switch it, a swipe sideways switches it, and the bar stays on top', async ({ page }) => {
    await openDemo(page);
    await page.locator('.picker-row').nth(2).tap();
    await expect(page.locator('.dig-col')).toHaveCount(1);
    await expect(page.locator('.dig-col')).toHaveAttribute('data-pile', 'same');

    await page.locator('.dig-kinds').getByRole('button', { name: /-1 down/ }).tap();
    await expect(page.locator('.dig-col')).toHaveAttribute('data-pile', 'down');
    await expect(page.locator('.dig-card').first()).toBeVisible();

    // A swipe to the left goes to the next column of the row of pills, to the right goes back.
    const stage = (await page.locator('.dig-stage').boundingBox()) as { x: number; y: number; width: number; height: number };
    const y = stage.y + 60;
    const swipe = async (from: number, to: number): Promise<void> => {
      await page.evaluate(
        ([x1, x2, yy]) => {
          const el = document.querySelector('.dig-stage') as HTMLElement;
          const fire = (type: string, x: number): void => {
            el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: yy as number, pointerId: 7, pointerType: 'touch', isPrimary: true }));
          };
          fire('pointerdown', x1 as number);
          for (let i = 1; i <= 6; i++) fire('pointermove', (x1 as number) + (((x2 as number) - (x1 as number)) * i) / 6);
          fire('pointerup', x2 as number);
        },
        [from, to, y],
      );
    };
    await swipe(300, 80);
    await expect(page.locator('.dig-col')).toHaveAttribute('data-pile', 'same');
    await swipe(80, 300);
    await expect(page.locator('.dig-col')).toHaveAttribute('data-pile', 'down');

    // The bar stays on top while the column scrolls past it.
    await page.evaluate(() => window.scrollTo(0, 400));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await expect(page.locator('.dig-now')).toBeInViewport();
    const bar = (await page.locator('.dig-now').boundingBox()) as { y: number };
    expect(bar.y).toBeLessThan(4);
  });

  test('a tap on a row brings the new selected track into view', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().tap();
    await expect(page.locator('.dig-now-title')).toHaveText('Anchor');
    await expect(page.locator('.dig-now-title')).toBeInViewport();
  });

  test('a tap on a card digs into that card', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().tap();
    const first = page.locator('.dig-col .dig-card').first();
    const title = await first.locator('.dig-card-title').innerText();
    await first.tap();
    await expect(page.locator('.dig-now-title')).toHaveText(title);
    await expect(page.locator('.dig-crumb')).toHaveCount(2);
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

  test('the hints speak of tapping and swiping, not of hover or arrow keys', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Show the three hints/ }).tap();
    let text = '';
    for (let i = 0; i < 3; i++) {
      text += `${await page.locator('.dig-tip').innerText()}\n`;
      if (i < 2) await page.getByRole('button', { name: 'Next' }).tap();
    }
    text = text.toLowerCase();
    expect(text).toContain('tap');
    expect(text).toContain('swipe');
    expect(text).not.toContain('hover');
    expect(text).not.toContain('arrow');
    expect(text).not.toContain('backspace');
    expect(text).not.toContain('flip');
  });
});
