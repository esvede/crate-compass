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
    await pile.locator('.dig-pile-head').hover();
    await expect(pile).toHaveClass(/fanned/);
    expect(await running()).toBe(0);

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

test('the card under the pointer comes to the top of a fanned pile', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  const pile = page.locator('.dig-pile[data-pile="same"]');
  await pile.locator('.dig-pile-head').hover();
  await expect(pile).toHaveClass(/fanned/);

  // The cards overlap when fanned. Point at the visible strip of one in the middle, then ask the
  // page which card is drawn on top at that card's own centre: it has to be the hovered one.
  const cards = pile.locator('.dig-card:not(.deep)');
  const boxes: { id: string; x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < (await cards.count()); i++) {
    const box = await cards.nth(i).boundingBox();
    const id = await cards.nth(i).getAttribute('data-card');
    if (box && id) boxes.push({ id, x: box.x, y: box.y, w: box.width, h: box.height });
  }
  boxes.sort((a, b) => a.y - b.y);
  const middle = boxes[1] as (typeof boxes)[number];
  await page.mouse.move(middle.x + 40, middle.y + 8);
  // Drawn on top means: the highest stacking order in its pile, and its face at full card height.
  await expect
    .poll(() =>
      pile.locator('.dig-card:not(.deep)').evaluateAll((els) => {
        const ranked = els
          .map((e) => ({ id: e.getAttribute('data-card'), z: Number(getComputedStyle(e).zIndex) }))
          .sort((a, b) => b.z - a.z);
        return ranked[0]?.id;
      }),
    )
    .toBe(middle.id);
  const face = await pile.locator(`.dig-card[data-card="${middle.id}"] .dig-card-in`).boundingBox();
  expect(face?.height ?? 0).toBeGreaterThanOrEqual(70);
});

/**
 * A slow sweep of the mouse through an open fan, 3px at a time, the way a DJ reads down a pile:
 * every card in the fan has to come up under the pointer at least once, going down and going up.
 * The card that lifts may never swallow the strip of the next one.
 */
for (const kind of ['down', 'same'] as const) {
  test(`a sweep through the open ${kind} pile reaches every card, in both directions`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 1000 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the demo library' }).click();
    await page.locator('.picker-row').nth(4).click();
    const pile = page.locator(`.dig-pile[data-pile="${kind}"]`);
    await pile.locator('.dig-pile-head').hover();
    await expect(pile).toHaveClass(/fanned/);
    await page.waitForTimeout(500);

    await page.evaluate(() => {
      const w = window as unknown as { hovered: Set<string> };
      w.hovered = new Set();
      document.addEventListener('pointerover', (e) => {
        const id = (e.target as Element | null)?.closest('.dig-card')?.getAttribute('data-card');
        if (id) w.hovered.add(id);
      });
    });
    const faces = await pile.locator('.dig-card:not(.deep)').evaluateAll((els) =>
      els.map((e) => ({ id: e.getAttribute('data-card') as string, ...e.getBoundingClientRect().toJSON() })),
    );
    expect(faces.length).toBeGreaterThanOrEqual(4);
    const x = Math.round((faces[0]?.left ?? 0) + 120);
    const top = Math.min(...faces.map((f) => f.top)) + 2;
    const bottom = Math.max(...faces.map((f) => f.top + 76)) - 2;
    const ids = faces.map((f) => f.id).sort();
    const hovered = (): Promise<string[]> =>
      page.evaluate(() => [...(window as unknown as { hovered: Set<string> }).hovered].sort());
    // Starting over counts the card already under the pointer: it got its pointerover earlier.
    const reset = (): Promise<void> =>
      page.evaluate(() => {
        const w = window as unknown as { hovered: Set<string> };
        w.hovered.clear();
        const under = document.querySelector('.dig-card:hover')?.getAttribute('data-card');
        if (under) w.hovered.add(under);
      });

    await page.mouse.move(x, top);
    await reset();
    for (let y = top; y <= bottom; y += 3) await page.mouse.move(x, y);
    expect(await hovered(), 'sweeping down').toEqual(ids);

    await reset();
    for (let y = bottom; y >= top; y -= 3) await page.mouse.move(x, y);
    expect(await hovered(), 'sweeping up').toEqual(ids);
  });
}

test('the pile that opens upward stays on the table, and its sentence stays off the middle', async ({ page }) => {
  // From 900px high the "same" pile opens upward; lower than that every pile opens downward.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.locator('.picker-row').nth(4).click();
  const pile = page.locator('.dig-pile[data-pile="same"]');
  await expect(pile).toHaveClass(/upward/);
  await pile.locator('.dig-pile-head').hover();
  await expect(pile).toHaveClass(/fanned/);
  await expect(pile.locator('.dig-pile-why')).toBeVisible();
  const counters = await page.locator('.dig-counters').boundingBox();
  const eyebrow = await page.locator('.dig-eyebrow').boundingBox();
  const why = await pile.locator('.dig-pile-why').boundingBox();
  const tops = await pile.locator('.dig-card:not(.deep)').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(counters && eyebrow && why).toBeTruthy();
  expect(Math.min(...tops)).toBeGreaterThanOrEqual((counters?.y ?? 0) + (counters?.height ?? 0));
  expect((why?.y ?? 0) + (why?.height ?? 0)).toBeLessThanOrEqual(eyebrow?.y ?? 0);
});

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

test('on a 1366x768 laptop all five piles are in view without a scroll, all three hints open', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.locator('.picker-row').nth(4).click();
  await page.getByRole('button', { name: /Show the three hints/ }).click();
  await expect(page.locator('.dig-hint')).toHaveCount(3);
  await page.mouse.move(2, 2);

  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const piles = await pilesInView(page);
  expect(piles.map((p) => p.kind).sort()).toEqual(['boost', 'down', 'relative', 'same', 'up']);
  for (const p of piles) {
    expect(p.top, `${p.kind} top`).toBeGreaterThanOrEqual(0);
    expect(p.bottom, `${p.kind} bottom`).toBeLessThanOrEqual(768);
  }
  // There is no room under the bottom row or above the table here: "same" still opens upward, over the
  // counters and never over the middle, and the bottom row opens upward into the empty cells beside it.
  for (const kind of ['same', 'relative', 'boost']) await expect(page.locator(`.dig-pile[data-pile="${kind}"]`)).toHaveClass(/upward/);
  for (const kind of ['up', 'down']) await expect(page.locator(`.dig-pile[data-pile="${kind}"]`)).not.toHaveClass(/upward/);
});

test('a fan in the bottom row stays on the table, above the footer', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await page.locator('.picker-row').nth(4).click();
  for (const kind of ['relative', 'boost']) {
    const pile = page.locator(`.dig-pile[data-pile="${kind}"]`);
    await pile.locator('.dig-pile-head').hover();
    await expect(pile).toHaveClass(/fanned/);
    await page.waitForTimeout(500);
    const lowest = await pile
      .locator('.dig-card:not(.deep) .dig-card-in, .dig-deeper')
      .evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().bottom + window.scrollY)));
    const footer = await page.locator('footer').evaluate((f) => f.getBoundingClientRect().top + window.scrollY);
    expect(lowest, kind).toBeLessThanOrEqual(footer);
    await page.mouse.move(2, 2);
  }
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

test('the trail survives a look at another tab, and "?" always brings back all three hints', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await page.locator('.dig-pile[data-pile="up"] .dig-card.front').click();
  await expect(page.locator('.dig-crumb')).toHaveCount(2);

  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByRole('tab', { name: 'Dig' }).click();
  await expect(page.locator('.dig-crumb')).toHaveCount(2);
  await expect(page.locator('.dig-centre-title')).toHaveText('Up One');

  const help = page.getByRole('button', { name: /Show the three hints/ });
  await help.click();
  await expect(page.locator('.dig-hint')).toHaveCount(3);
  await help.click();
  await expect(page.locator('.dig-hint')).toHaveCount(3);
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

  test('a tap on the header fans the pile open, and the next tap closes it', async ({ page }) => {
    await importFixture(page);
    await page.getByRole('button', { name: /Anchor/ }).first().tap();
    const pile = page.locator('.dig-pile').first();
    await pile.locator('.dig-pile-head').scrollIntoViewIfNeeded();
    await tapCentreOf(page, '.dig-pile .dig-pile-head');
    await expect(pile).toHaveClass(/fanned/);
    await tapCentreOf(page, '.dig-pile .dig-pile-head');
    await expect(pile).not.toHaveClass(/fanned/);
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
    const text = (await page.locator('.dig-hints').innerText()).toLowerCase();
    expect(text).toContain('tap');
    expect(text).not.toContain('hover');
    expect(text).not.toContain('arrow');
    expect(text).not.toContain('backspace');
  });
});
