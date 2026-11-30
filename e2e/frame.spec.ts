import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * The app inside the window: every key label fits in every notation and every tab, the wheel has no
 * label under a bar or a ring, the page never shifts between tabs, and the app and its Legend button
 * stand inside the window with a little room around them. Measured on a library of 750 tracks, the
 * size of a real collection, and on the demo.
 */

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
];
const TABS = ['Dig', 'Key wheel', 'Library', 'Records', 'Set builder', 'Report'];
const NOTATIONS = ['number-letter', 'open-key', 'musical'] as const;

// A real scrollbar takes room from the page, a hidden one does not: without this the shift that a page
// scrollbar causes could never show in a headless browser.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

async function openLibrary(page: Page, count?: number): Promise<void> {
  await page.goto(count === undefined ? '/' : `/?demoCount=${count}`);
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
}

async function openTab(page: Page, tab: string): Promise<void> {
  await page.getByRole('tab', { name: tab }).click();
  await page.waitForTimeout(220);
}

/** Every key label on the screen that is cut off by a box that clips it, or that spills out of its own cell. */
const clippedKeys = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const keyText = /^(\d{1,2}[ABmd]|[A-G][b#]? (?:major|minor))$/;
    const found: string[] = [];
    const walker = document.createTreeWalker(document.querySelector('.workspace') as Node, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? '').trim();
      const el = node.parentElement;
      if (!el || !keyText.test(text)) continue;
      if (el.closest('.print-only, .visually-hidden, option')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width === 0) continue;
      // Spilling out of the cell it sits in.
      const cell = el.parentElement;
      if (cell && cell.scrollWidth > cell.clientWidth + 1 && getComputedStyle(cell).overflow === 'visible') {
        found.push(`${text}: spills out of its cell (${cell.className})`);
      }
      // Cut by a box that clips: the part of the box the text may use stops at its client edge, so a scrollbar is outside it.
      for (let a: HTMLElement | null = el; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const rect = a.getBoundingClientRect();
        const left = rect.left + a.clientLeft;
        const right = left + a.clientWidth;
        // The track lists keep a little air between the label and their scrollbar.
        const air = el.closest('.picker-row-key') ? 4 : 0;
        if (box.left < left - 0.5 || box.right > right - air + 0.5) {
          found.push(`${text}: cut by ${a.className || a.tagName} (${Math.round(box.left)}-${Math.round(box.right)} in ${Math.round(left)}-${Math.round(right)})`);
          break;
        }
      }
    }
    return found;
  });

for (const size of SIZES) {
  test.describe(`key labels at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('no key in any tab or notation is cut off by an edge', async ({ page }) => {
      await openLibrary(page, 750);
      await page.locator('.picker-row').nth(2).click();
      for (const notation of NOTATIONS) {
        await page.getByLabel('Key notation').selectOption(notation);
        for (const tab of TABS) {
          await openTab(page, tab);
          if (tab === 'Key wheel') {
            await page.locator('.wheel-segment:not(.empty)').nth(3).click();
            await page.waitForTimeout(150);
          }
          expect(await clippedKeys(page), `${notation} on ${tab}`).toEqual([]);
        }
      }
    });
  });
}

/** What the key wheel draws: the label of every key, the bars (ticks) and the ring round the selected key. */
const wheelOverlaps = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const svg = document.querySelector('.wheel-svg') as unknown as SVGSVGElement;
    const toUser = svg.getScreenCTM()?.inverse();
    if (!toUser) return ['no wheel'];
    const labels = Array.from(svg.querySelectorAll<SVGTextElement>('text.wheel-label'));
    const ticks = Array.from(svg.querySelectorAll<SVGGeometryElement>('path.wheel-tick'));
    const ring = svg.querySelector<SVGGraphicsElement>('.wheel-cur-dot');
    const found: string[] = [];
    for (const label of labels) {
      const text = label.textContent ?? '';
      const box = label.getBoundingClientRect();
      // Points of the label's own box, a little inside its edge.
      const points: DOMPoint[] = [];
      for (let ix = 0; ix <= 8; ix++) {
        for (let iy = 0; iy <= 2; iy++) {
          const px = box.left + 1 + ((box.width - 2) * ix) / 8;
          const py = box.top + 2 + ((box.height - 4) * iy) / 2;
          points.push(new DOMPoint(px, py).matrixTransform(toUser));
        }
      }
      for (const tick of ticks) {
        if (points.some((p) => tick.isPointInFill(p))) found.push(`${text} is under a bar`);
      }
      for (const other of labels) {
        if (other === label) continue;
        const o = other.getBoundingClientRect();
        if (box.left < o.right && box.right > o.left && box.top < o.bottom - 3 && box.bottom - 3 > o.top) {
          found.push(`${text} touches ${other.textContent ?? ''}`);
        }
      }
      if (ring) {
        const r = ring.getBoundingClientRect();
        const own = label.classList.contains('cur');
        if (own) {
          // The ring goes round the whole label, with room to spare.
          if (box.left < r.left + 2 || box.right > r.right - 2 || box.top < r.top + 1 || box.bottom > r.bottom - 1) {
            found.push(`the ring of ${text} does not go round its label`);
          }
        } else if (box.left < r.right + 1 && box.right > r.left - 1 && box.top < r.bottom + 1 && box.bottom > r.top - 1) {
          found.push(`the ring touches ${text}`);
        }
      }
    }
    return found;
  });

for (const size of SIZES) {
  test.describe(`the key wheel at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    for (const notation of NOTATIONS) {
      test(`labels clear of the bars and the ring of the selected key, ${notation}`, async ({ page }) => {
        await openLibrary(page, 750);
        await page.getByLabel('Key notation').selectOption(notation);
        await openTab(page, 'Key wheel');
        // Walk the selection over tracks of different keys: the ring moves with it.
        const rows = page.locator('.picker-row');
        for (const index of [0, 3, 7, 12, 20]) {
          await rows.nth(index).click();
          await page.waitForTimeout(650);
          expect(await wheelOverlaps(page), `${notation}, track ${index}`).toEqual([]);
        }
      });
    }
  });
}

test.describe('the key wheel, hovered', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('the outline of a hovered key never runs through its label', async ({ page }) => {
    await openLibrary(page, 750);
    await page.getByLabel('Key notation').selectOption('musical');
    await openTab(page, 'Key wheel');
    await page.locator('.picker-row').nth(2).click();
    const segments = page.locator('.wheel-segment:not(.empty)');
    const count = await segments.count();
    expect(count).toBeGreaterThan(12);
    for (let i = 0; i < count; i++) {
      await segments.nth(i).hover();
      await page.waitForTimeout(320);
      const hit = await page.evaluate(() => {
        const svg = document.querySelector('.wheel-svg') as unknown as SVGSVGElement;
        const toUser = svg.getScreenCTM()?.inverse();
        const lit = svg.querySelector<SVGGeometryElement>('.wheel-segment.lit');
        if (!toUser || !lit) return 'nothing is lit';
        // The outline of the wedge as it is drawn on screen, with whatever transform the hover gave it.
        const shown = getComputedStyle(lit).transform;
        if (shown !== 'none' && shown !== 'matrix(1, 0, 0, 1, 0, 0)') return `the wedge is moved by ${shown}`;
        const name = lit.getAttribute('aria-label')?.split(':')[0] ?? '';
        const label = Array.from(svg.querySelectorAll<SVGTextElement>('text.wheel-label')).find((t) => t.textContent === name);
        if (!label) return `no label for ${name}`;
        const box = label.getBoundingClientRect();
        for (let ix = 0; ix <= 12; ix++) {
          for (let iy = 0; iy <= 2; iy++) {
            const p = new DOMPoint(box.left + (box.width * ix) / 12, box.top + 2 + ((box.height - 4) * iy) / 2).matrixTransform(toUser);
            if (lit.isPointInStroke(p)) return `the outline of ${name} runs through its label`;
          }
        }
        return '';
      });
      expect(hit, `segment ${i}`).toBe('');
    }
  });
});

test.describe('the Key wheel header', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('has no line saying what the wheel shows', async ({ page }) => {
    await openLibrary(page, 750);
    await openTab(page, 'Key wheel');
    await page.locator('.picker-row').nth(2).click();
    await expect(page.locator('.now-title')).toBeVisible();
    await expect(page.getByText('the wheel shows what mixes from it')).toHaveCount(0);
  });
});

for (const size of SIZES) {
  test.describe(`the page frame at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('the header does not move and the page has no scrollbar of its own, on any tab', async ({ page }) => {
      await openLibrary(page, 750);
      await page.locator('.picker-row').nth(2).click();
      const measure = (): Promise<{ x: number; right: number; top: number; scrolls: boolean; room: number }> =>
        page.evaluate(() => {
          const de = document.documentElement;
          const tabs = (document.querySelector('.tabs') as HTMLElement).getBoundingClientRect();
          return {
            x: tabs.left,
            right: tabs.right,
            top: tabs.top,
            scrolls: de.scrollHeight > de.clientHeight || de.scrollWidth > de.clientWidth,
            room: window.innerWidth - de.clientWidth,
          };
        });
      const first = await measure();
      for (const tab of TABS) {
        await openTab(page, tab);
        const now = await measure();
        expect(now.scrolls, `${tab}: the page scrolls`).toBe(false);
        expect(now.room, `${tab}: the page has a scrollbar`).toBe(0);
        // A tab that is not a long text fits the room it gets, without a scrollbar of its own.
        if (tab !== 'Report' && tab !== 'Records') {
          const panel = await page.evaluate(() => {
            const p = document.querySelector('.panel') as HTMLElement;
            return { over: p.scrollHeight - p.clientHeight, sideways: p.scrollWidth - p.clientWidth };
          });
          expect(panel.over, `${tab}: the work area scrolls`).toBeLessThanOrEqual(0);
          expect(panel.sideways, `${tab}: the work area scrolls sideways`).toBeLessThanOrEqual(0);
        }
        expect(now.x, `${tab}: the header moved sideways`).toBe(first.x);
        expect(now.right, `${tab}: the header changed width`).toBe(first.right);
        expect(now.top, `${tab}: the header moved down`).toBe(first.top);
      }
    });

    for (const theme of ['dark', 'light']) {
      for (const count of [undefined, 750]) {
        test(`the app and the Legend button stand inside the window, ${theme}, ${count ?? 300} tracks`, async ({ page }) => {
          await page.emulateMedia({ colorScheme: theme as 'light' | 'dark' });
          await openLibrary(page, count);
          const brightness = await page.evaluate(() => {
            const [r = 0, g = 0, b = 0] = (getComputedStyle(document.body).backgroundColor.match(/\d+/g) ?? []).map(Number);
            return (r + g + b) / 3;
          });
          expect(brightness > 128, 'the page is in the theme that was asked for').toBe(theme === 'light');
          await page.locator('.picker-row').nth(2).click();
          for (const tab of TABS) {
            await openTab(page, tab);
            const m = await page.evaluate(() => {
              const box = (sel: string): DOMRect => (document.querySelector(sel) as HTMLElement).getBoundingClientRect();
              const main = document.querySelector('main') as HTMLElement;
              const cs = getComputedStyle(main);
              const mainRect = main.getBoundingClientRect();
              return {
                inner: { w: window.innerWidth, h: window.innerHeight },
                main: { left: mainRect.left, right: mainRect.right, top: mainRect.top, bottom: mainRect.bottom },
                content: { right: mainRect.right - parseFloat(cs.paddingRight), left: mainRect.left + parseFloat(cs.paddingLeft) },
                tabs: box('.tabs'),
                legend: box('.legend-btn'),
                footer: box('footer'),
              };
            });
            const where = `${tab}, ${theme}`;
            // The whole app in the window, with a little room round it.
            expect(m.main.top, where).toBeGreaterThanOrEqual(0);
            expect(m.main.bottom, `${where}: the app is taller than the window`).toBeLessThanOrEqual(m.inner.h + 0.5);
            expect(m.tabs.left, `${where}: header room on the left`).toBeGreaterThanOrEqual(16);
            expect(m.inner.w - m.tabs.right, `${where}: header room on the right`).toBeGreaterThanOrEqual(16);
            // The Legend button and the footer are inside the same frame as the header.
            expect(m.legend.right, `${where}: Legend outside the frame`).toBeLessThanOrEqual(m.content.right + 0.5);
            expect(Math.abs(m.legend.right - m.tabs.right), `${where}: Legend is not at the edge of the header`).toBeLessThanOrEqual(1);
            expect(m.legend.left, where).toBeGreaterThan(m.content.left);
            expect(m.inner.h - m.legend.bottom, `${where}: room under Legend`).toBeGreaterThanOrEqual(6);
            expect(m.footer.left, where).toBeGreaterThanOrEqual(m.content.left - 0.5);
            expect(m.footer.right, where).toBeLessThanOrEqual(m.content.right + 0.5);
            expect(m.footer.bottom, `${where}: the footer is cut by the window`).toBeLessThanOrEqual(m.inner.h);
          }
        });
      }
    }

    test('the open legend card stays inside the window and the frame', async ({ page }) => {
      await openLibrary(page, 750);
      await page.locator('.legend-btn').click();
      const card = await page.locator('.legend-card').boundingBox();
      const tabs = await page.locator('.tabs').boundingBox();
      expect(card).not.toBeNull();
      expect(tabs).not.toBeNull();
      expect(card?.y ?? -1).toBeGreaterThanOrEqual(0);
      expect((card?.y ?? 0) + (card?.height ?? 0)).toBeLessThanOrEqual(size.height);
      expect((card?.x ?? 0) + (card?.width ?? 0)).toBeLessThanOrEqual((tabs?.x ?? 0) + (tabs?.width ?? 0) + 0.5);
    });

    test('the buttons on the right of the header sit on its line, with no gap', async ({ page }) => {
      await openLibrary(page, 750);
      const m = await page.evaluate(() => {
        const tabs = (document.querySelector('.tabs') as HTMLElement).getBoundingClientRect();
        const bottoms = ['#notation', '#pitch-range', '.theme-toggle'].map((sel) =>
          Math.round((document.querySelector(sel) as HTMLElement).getBoundingClientRect().bottom * 10) / 10,
        );
        return { lineTop: tabs.bottom - 1, lineBottom: tabs.bottom, bottoms };
      });
      for (const bottom of m.bottoms) {
        // The bottom edge of a button is the line itself: not above it, and not below it either.
        expect(bottom).toBeGreaterThanOrEqual(m.lineTop);
        expect(bottom).toBeLessThanOrEqual(m.lineBottom);
      }
    });
  });
}
