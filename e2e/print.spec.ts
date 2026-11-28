import { expect, test } from '@playwright/test';
import { pdfText } from './pdfText';

/**
 * Printing is the one feature where a computed style proves nothing: the CSS can look right while
 * the paper comes out empty, which is exactly what happened when the print rules hid every
 * ancestor of the set list and collapsed it to height 0. So this prints to a real PDF and reads
 * the text back out of it, in light and in dark mode, because a DJ prints from whichever one they
 * happen to be using.
 *
 * And from every tab: Ctrl+P works wherever the DJ is, and the set list only lived inside the set
 * builder, so printing from the library put a half dark screenshot of the app on the paper.
 */

const SCHEMES = ['light', 'dark'] as const;
const TABS = ['Set builder', 'Library', 'Next track', 'Report'] as const;

function squash(text: string): string {
  return text.replace(/\s+/g, '');
}

for (const scheme of SCHEMES) {
  test(`the set list is really on the printed page from every tab in ${scheme} mode`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: scheme });
    const page = await context.newPage();
    try {
      await page.goto('/');
      await page.getByRole('button', { name: 'Try the demo library' }).click();
      await expect(page.getByRole('heading', { name: 'Demo library' })).toBeVisible();
      await page.getByRole('tab', { name: 'Set builder' }).click();

      const adder = page.getByLabel('Add a track');
      for (let i = 0; i < 4; i++) {
        await adder.fill('o');
        await page.locator('.set-builder > .set-search .pick-list button').nth(i).click();
      }
      await expect(page.locator('.set-row')).toHaveCount(4);

      const expected = await page.locator('.print-only li').allInnerTexts();
      expect(expected).toHaveLength(4);

      for (const tab of TABS) {
        await page.getByRole('tab', { name: tab, exact: true }).click();
        await page.emulateMedia({ media: 'print' });

        // The list and every box it sits in must have a real height: that is what went wrong before.
        const chain = await page.evaluate(() => {
          const list = document.querySelector('.print-only');
          const boxes: { tag: string; height: number; display: string }[] = [];
          for (let el: Element | null = list; el; el = el.parentElement) {
            boxes.push({
              tag: el.tagName,
              height: el.getBoundingClientRect().height,
              display: getComputedStyle(el).display,
            });
          }
          return boxes;
        });
        expect(chain.length, `the set list must exist while printing from ${tab}`).toBeGreaterThan(3);
        for (const box of chain) {
          expect(box.display, `${box.tag} must not be hidden while printing from ${tab}`).not.toBe('none');
          expect(box.height, `${box.tag} must have a height while printing from ${tab}`).toBeGreaterThan(0);
        }

        const pdf = await page.pdf({ format: 'A4', printBackground: true });
        const text = squash(pdfText(pdf));
        expect(text, `"My set" must be on the paper printed from ${tab}`).toContain(squash('My set'));
        for (const line of expected) expect(text, `${line} must be on the paper printed from ${tab}`).toContain(squash(line));
        // Nothing hidden may still claim space: one page of four tracks, not a second, empty one.
        const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
        expect(pages, `printing from ${tab} must give one page`).toBe(1);

        await page.emulateMedia({ media: 'screen' });
      }
    } finally {
      await context.close();
    }
  });
}

test('printing an empty set says so instead of printing a blank page', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the demo library' }).click();
    await expect(page.getByRole('heading', { name: 'Demo library' })).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    const text = squash(pdfText(pdf));
    expect(text).toContain(squash('This set is empty'));
  } finally {
    await context.close();
  }
});
