// The screenshots the README shows. Run "npm run build" first, then "node scripts/screenshots.mjs".
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4174, strictPort: true } });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });

const shot = (name) => page.screenshot({ path: `docs/screenshots/${name}.png` });

await page.goto('http://localhost:4174/');
await page.getByRole('button', { name: 'Try the demo library' }).click();
await page.waitForSelector('.dig-stage');

// Dig: a track in the bar on top, five columns under it. The first-run tip is put away for the picture.
await page.locator('.picker-row').nth(2).click();
await page.getByRole('button', { name: 'Hide the tips' }).click();
await page.mouse.move(2, 2);
await page.waitForTimeout(800);
await shot('dig');

await page.getByRole('tab', { name: 'Library' }).click();
await shot('library');

await page.getByRole('tab', { name: 'Records' }).click();
await shot('records');

await page.getByRole('tab', { name: 'Key wheel' }).click();
await page.locator('.wheel-segment:not(.empty)').first().hover();
await page.waitForTimeout(300);
await shot('wheel');

await page.getByRole('tab', { name: 'Set builder' }).click();
const adder = page.getByLabel('Search title or artist');
for (let i = 0; i < 4; i++) {
  await adder.fill('a');
  await page.locator('.set-builder .picker-row').nth(i).click();
}
await page.mouse.move(700, 600);
await page.waitForTimeout(1200);
await shot('set');

// The legend, open over the Dig screen.
await page.getByRole('tab', { name: 'Dig' }).click();
await page.getByRole('button', { name: 'Legend', exact: true }).click();
await page.waitForTimeout(400);
await shot('legend');

await page.close();

// Dig on a phone: one column at a time, the bar on top.
const phone = await browser.newPage({
  viewport: { width: 390, height: 844 },
  colorScheme: 'light',
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
});
await phone.goto('http://localhost:4174/');
await phone.getByRole('button', { name: 'Try the demo library' }).click();
await phone.waitForSelector('.dig-stage');
await phone.locator('.picker-row').nth(2).tap();
await phone.getByRole('button', { name: 'Hide the tips' }).tap();
await phone.waitForTimeout(800);
await phone.screenshot({ path: 'docs/screenshots/dig-phone.png' });
await phone.close();
await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
