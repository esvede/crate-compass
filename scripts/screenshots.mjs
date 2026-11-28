// The six screenshots the README shows. Run "npm run build" first, then "node scripts/screenshots.mjs".
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4174, strictPort: true } });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });

const shot = (name) => page.screenshot({ path: `docs/screenshots/${name}.png` });

await page.goto('http://localhost:4174/');
await page.getByRole('button', { name: 'Try the demo library' }).click();
await page.waitForSelector('.dig-stage');

// Dig: a track in the middle, five piles around it.
await page.locator('.dig-row').nth(2).click();
await page.waitForTimeout(800);
await shot('dig');

// The same board with one pile fanned open under the pointer.
await page.locator('.dig-pile[data-pile="up"]').hover();
await page.waitForTimeout(800);
await shot('dig-fan');
await page.mouse.move(0, 0);

await page.getByRole('tab', { name: 'Library' }).click();
await shot('library');

await page.getByRole('tab', { name: 'Records' }).click();
await shot('records');

await page.getByRole('tab', { name: 'Key wheel' }).click();
await page.locator('.wheel-segment:not(.empty)').first().hover();
await page.waitForTimeout(300);
await shot('wheel');

await page.getByRole('tab', { name: 'Set builder' }).click();
const adder = page.getByLabel('Add a track');
for (let i = 0; i < 4; i++) {
  await adder.fill('a');
  await page.locator('.set-builder .pick-list button').nth(i).click();
}
await shot('set');

await page.close();
await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
