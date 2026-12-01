import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Short text never breaks early: the sentence in the footer stands on the full width of the footer on a phone,
 * on the start screen and next to a library (a strip reserved at the right for the Legend button once made it
 * break after "Nothing is"). The room for the button is below the text.
 */

test.use({ viewport: { width: 390, height: 844 } });

async function footerSpace(page: Page): Promise<{ free: number; padBottom: number }> {
  return page.evaluate(() => {
    const footer = document.querySelector('footer') as HTMLElement;
    const text = footer.querySelector('.footer-text') as HTMLElement;
    const cs = getComputedStyle(footer);
    const room = footer.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return { free: room - text.getBoundingClientRect().width, padBottom: parseFloat(cs.paddingBottom) };
  });
}

test('the footer sentence has the full width of the footer on the start screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer .footer-text')).toBeVisible();
  const { free } = await footerSpace(page);
  expect(free).toBeLessThan(2);
});

test('the footer sentence has the full width of the footer next to a library, with room below for the Legend button', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  const { free, padBottom } = await footerSpace(page);
  expect(free).toBeLessThan(2);
  expect(padBottom).toBeGreaterThanOrEqual(48);
});

test('the footer sentence only breaks between its two sentences, on every width', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.locator('footer .footer-text .keep').first()).toBeVisible();
    const lines = await page.locator('footer .footer-text .keep').evaluateAll((spans) => spans.map((s) => s.getClientRects().length));
    expect(lines, `at ${width}px`).toEqual([1, 1]);
  }
});
