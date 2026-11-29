import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function openDemo(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
}

/** How far the page is taller than the window: 0 when everything fits. */
const pageOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

/** Boxes that show a scrollbar of their own, and whether it is the thin themed kind. */
const scrollbars = (page: Page): Promise<{ box: string; thin: boolean; horizontal: boolean }[]> =>
  page.evaluate(() => {
    const found: { box: string; thin: boolean; horizontal: boolean }[] = [];
    for (const el of Array.from(document.querySelectorAll('*'))) {
      if (el === document.documentElement || el === document.body) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.display === 'inline') continue;
      if (!['auto', 'scroll'].includes(cs.overflowY) && !['auto', 'scroll'].includes(cs.overflowX)) continue;
      const vertical = el.scrollHeight > el.clientHeight + 1 && ['auto', 'scroll'].includes(cs.overflowY);
      const horizontal = el.scrollWidth > el.clientWidth + 1 && ['auto', 'scroll'].includes(cs.overflowX);
      if (vertical || horizontal) found.push({ box: el.className.toString(), thin: cs.scrollbarWidth === 'thin', horizontal });
    }
    return found;
  });

for (const size of [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
]) {
  test.describe(`the app frame at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('every tab that works on a track fills the window and the page does not scroll', async ({ page }) => {
      await openDemo(page);
      await page.locator('.picker-row').nth(2).click();
      for (const tab of ['Dig', 'Library', 'Key wheel', 'Set builder']) {
        await page.getByRole('tab', { name: tab }).click();
        await page.waitForTimeout(250);
        expect(await pageOverflow(page), tab).toBeLessThanOrEqual(0);
      }
    });

    test('scrolling boxes are thin and themed, and no list scrolls sideways', async ({ page }) => {
      await openDemo(page);
      await page.locator('.picker-row').nth(2).click();
      for (const tab of ['Dig', 'Library', 'Key wheel', 'Set builder']) {
        await page.getByRole('tab', { name: tab }).click();
        await page.waitForTimeout(250);
        const bars = await scrollbars(page);
        for (const bar of bars) {
          expect(bar.horizontal, `${tab}: ${bar.box} scrolls sideways`).toBe(false);
          expect(bar.thin, `${tab}: ${bar.box} has the default scrollbar`).toBe(true);
        }
      }
    });
  });
}

test('the same track list sits on the left of Dig, Key wheel and Set builder', async ({ page }) => {
  await openDemo(page);
  const boxes: { x: number; width: number }[] = [];
  for (const tab of ['Dig', 'Key wheel', 'Set builder']) {
    await page.getByRole('tab', { name: tab }).click();
    const box = await page.locator('.picker').boundingBox();
    expect(box, tab).not.toBeNull();
    boxes.push({ x: Math.round(box?.x ?? -1), width: Math.round(box?.width ?? -1) });
    await expect(page.locator('.picker-row').first()).toBeVisible();
  }
  expect(boxes[1]).toEqual(boxes[0]);
  expect(boxes[2]).toEqual(boxes[0]);
  expect(boxes[0]?.x).toBeLessThan(100);
});

test('what is typed in the track list stays when the tab changes', async ({ page }) => {
  await openDemo(page);
  await page.getByLabel('Search title or artist').fill('zzzzz');
  await expect(page.locator('.picker-count')).toContainText('0 of 300');
  await page.getByRole('tab', { name: 'Key wheel' }).click();
  await expect(page.getByLabel('Search title or artist')).toHaveValue('zzzzz');
});

test.describe('the selected track', () => {
  test('is shown big at the top of the Key wheel and the Set builder, and follows a click in the list', async ({ page }) => {
    await openDemo(page);
    for (const tab of ['Key wheel', 'Set builder']) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.locator('.now')).toBeVisible();
    }
    await page.getByRole('tab', { name: 'Key wheel' }).click();
    const row = page.locator('.picker-row').nth(4);
    const title = ((await row.locator('.picker-row-title').textContent()) ?? '').trim();
    await row.click();
    await expect(page.locator('.now-title')).toContainText(title);
    await expect(page.locator('.now-key')).toBeVisible();
    await expect(page.locator('.picker-row.current')).toHaveCount(1);
    await page.getByRole('tab', { name: 'Set builder' }).click();
    await expect(page.locator('.now-title')).toContainText(title);
  });
});

test.describe('the key wheel', () => {
  test('a hovered segment lights up on itself and nothing stays behind when the pointer leaves', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('tab', { name: 'Key wheel' }).click();
    await page.locator('.picker-row').nth(2).click();
    const segment = page.locator('.wheel-segment:not(.empty)').nth(3);
    await segment.hover();
    await expect(page.locator('.wheel-segment.lit')).toHaveCount(1);
    await expect(page.locator('.key-list')).toBeVisible();
    await page.mouse.move(2, 2);
    await expect(page.locator('.wheel-segment.lit')).toHaveCount(0);
    await expect(page.locator('.key-list')).toHaveCount(0);

    // A click pins the list; the browser's own focus box (the bounding rectangle of the path) is off.
    await segment.click();
    await page.mouse.move(2, 2);
    const outlines = await page
      .locator('.wheel-segment')
      .evaluateAll((all) => all.filter((el) => getComputedStyle(el).outlineStyle !== 'none').length);
    expect(outlines).toBe(0);
    await expect(page.locator('.wheel-segment.pinned')).toHaveCount(1);
  });

  test('the tracks of a chosen key read like the cards of the Dig table', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('tab', { name: 'Key wheel' }).click();
    await page.locator('.picker-row').nth(2).click();
    await page.locator('.wheel-segment:not(.empty)').first().click();
    const row = page.locator('.key-list .key-row').first();
    await expect(row).toBeVisible();
    await expect(row.locator('.key-row-key .kg')).toBeVisible();
    await expect(row.locator('.key-row-artist')).toBeVisible();
    await expect(row.locator('.key-row-foot')).toContainText('BPM');
    // No underlined link list any more.
    await expect(page.locator('.key-list button.link')).toHaveCount(0);
  });
});

test.describe('the set builder', () => {
  test('adds a track with a click, with its + and by dragging it into the set', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('tab', { name: 'Set builder' }).click();
    for (const i of [1, 3, 6]) await page.locator('.picker-row').nth(i).click();
    await expect(page.locator('.set-row')).toHaveCount(3);

    await page.locator('.picker-row').nth(9).dragTo(page.locator('.set-row').nth(1), { targetPosition: { x: 60, y: 4 } });
    await expect(page.locator('.set-row')).toHaveCount(4);

    await page.locator('.virtual-row').nth(12).hover();
    await page.locator('.picker-add').nth(8).click();
    await expect(page.locator('.set-row')).toHaveCount(5);
    // One join between every two tracks, in the colour of its jump.
    await expect(page.locator('.set-link')).toHaveCount(4);
    await expect(page.locator('.set-link-mark').first()).toBeVisible();
  });

  test('a dropped track lands where it was dropped, and the selected track follows', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('tab', { name: 'Set builder' }).click();
    await page.locator('.picker-row').nth(1).click();
    await page.locator('.picker-row').nth(2).click();
    // The first text of the title: a row coloured by the selected track also carries a tag after it.
    const dragged = (
      (await page.locator('.picker-row').nth(5).locator('.picker-row-title').evaluate((el) => el.childNodes[0]?.textContent ?? '')) ?? ''
    ).trim();
    await page.locator('.picker-row').nth(5).dragTo(page.locator('.set-row').nth(0), { targetPosition: { x: 60, y: 4 } });
    await expect(page.locator('.set-row')).toHaveCount(3);
    await expect(page.locator('.set-row').first().locator('.set-row-title')).toContainText(dragged);
    await expect(page.locator('.now-title')).toContainText(dragged);
  });

  test('the energy curve is drawn once two tracks have an energy', async ({ page }) => {
    await openDemo(page);
    await page.getByRole('tab', { name: 'Set builder' }).click();
    await expect(page.locator('.energy-curve')).toHaveCount(0);
    for (const i of [0, 1, 2, 3]) await page.locator('.picker-row').nth(i).click();
    await expect(page.locator('.energy-curve')).toHaveCount(1);
  });
});

test.describe('the dig', () => {
  test('twenty small wheel events flip nothing, and one notch flips one card', async ({ page }) => {
    await openDemo(page);
    await page.locator('.picker-row').nth(2).click();
    const pile = page.locator('.dig-pile[data-pile="same"]');
    const front = pile.locator('.dig-card.front');
    const before = await front.getAttribute('data-card');
    await pile.evaluate(async (el) => {
      for (let i = 0; i < 20; i++) {
        el.dispatchEvent(new WheelEvent('wheel', { deltaY: 4, deltaMode: 0, bubbles: true, cancelable: true }));
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
    });
    await page.waitForTimeout(500);
    expect(await front.getAttribute('data-card')).toBe(before);

    await pile.evaluate((el) => el.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, deltaMode: 0, bubbles: true, cancelable: true })));
    await expect(front).not.toHaveAttribute('data-card', before ?? '');
    const after = await front.getAttribute('data-card');
    // The pause after a flip swallows the tail of the same gesture.
    await pile.evaluate((el) => el.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, deltaMode: 0, bubbles: true, cancelable: true })));
    await page.waitForTimeout(100);
    expect(await front.getAttribute('data-card')).toBe(after);
  });

  test('a fanned pile never covers the middle or another pile', async ({ page }) => {
    await openDemo(page);
    await page.locator('.picker-row').nth(2).click();
    for (const kind of ['same', 'up', 'boost', 'relative', 'down']) {
      const pile = page.locator(`.dig-pile[data-pile="${kind}"]`);
      if ((await pile.locator('.dig-card:not(.deep)').count()) === 0) continue;
      await pile.locator('.dig-pile-head').hover();
      await expect(pile).toHaveClass(/fanned/);
      await page.waitForTimeout(550);
      const hits = await page.evaluate((id) => {
        const meets = (a: DOMRect, b: DOMRect): boolean => !(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1);
        const fan = Array.from(document.querySelectorAll(`.dig-pile[data-pile="${id}"] .dig-card:not(.deep) .dig-card-in`)).map((e) => e.getBoundingClientRect());
        const centre = Array.from(document.querySelector('.dig-centre')?.children ?? [])
          .filter((c) => c.tagName !== 'DIALOG')
          .map((c) => c.getBoundingClientRect())
          .filter((r) => r.width > 0);
        const others = Array.from(document.querySelectorAll('.dig-pile'))
          .filter((p) => (p as HTMLElement).dataset['pile'] !== id)
          .flatMap((p) => Array.from(p.querySelectorAll('.dig-card:not(.deep) .dig-card-in')).map((e) => e.getBoundingClientRect()));
        return { centre: fan.some((f) => centre.some((c) => meets(f, c))), pile: fan.some((f) => others.some((o) => meets(f, o))) };
      }, kind);
      expect(hits, kind).toEqual({ centre: false, pile: false });
      await page.mouse.move(2, 2);
    }
  });

  test('the trail is one line, shows the last five steps, and folds the older ones behind +N', async ({ page }) => {
    await openDemo(page);
    await page.locator('.picker-row').nth(2).click();
    for (let i = 0; i < 14; i++) {
      const piles = await page.locator('.dig-pile .dig-card.front').count();
      await page.locator('.dig-pile .dig-card.front').nth(i % piles).click({ force: true });
      await expect(page.locator('.dig-trail-label')).toHaveText(`trail ${i + 2}`);
    }
    await page.mouse.move(2, 2);
    await expect(page.locator('.dig-crumb')).toHaveCount(5);
    await expect(page.locator('.dig-more')).toHaveText('+10');
    await expect(page.locator('.dig-crumb.here')).toHaveCount(1);
    // One line: no chip sits on a row of its own.
    const lines = await page.locator('.dig-trail').evaluate((nav) => {
      const centres = Array.from(nav.children).map((c) => c.getBoundingClientRect()).map((r) => r.top + r.height / 2);
      return Math.max(...centres) - Math.min(...centres);
    });
    expect(lines).toBeLessThan(12);
    // A chip carries the key mark and a title cut with an ellipsis, never a wrapped line.
    await expect(page.locator('.dig-crumb .kg').first()).toBeVisible();

    // Older steps are behind +N, and a click there jumps back to that step.
    await page.locator('.dig-more').click();
    await expect(page.locator('.dig-more-item')).toHaveCount(10);
    await page.locator('.dig-more-item').nth(3).click();
    await expect(page.locator('.dig-trail-label')).toHaveText('trail 4');
    await expect(page.locator('.dig-more')).toHaveCount(0);
  });

  test('a click in the list starts a new trail, and the same track twice is no step', async ({ page }) => {
    await openDemo(page);
    await page.locator('.picker-row').nth(2).click();
    await page.locator('.dig-pile[data-pile="same"] .dig-card.front').click({ force: true });
    await page.locator('.dig-pile[data-pile="up"] .dig-card.front').click({ force: true });
    await expect(page.locator('.dig-trail-label')).toHaveText('trail 3');
    await page.locator('.picker-row').nth(7).click();
    await expect(page.locator('.dig-trail-label')).toHaveText('trail 1');
    await page.locator('.picker-row.current').click();
    await expect(page.locator('.dig-trail-label')).toHaveText('trail 1');
  });
});
