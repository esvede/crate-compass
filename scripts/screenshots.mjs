// Takes the phase screenshots. Run "npm run build" first, then "node scripts/screenshots.mjs".
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4174, strictPort: true } });
const browser = await chromium.launch();
for (const scheme of ['dark', 'light']) {
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 2 });
    await page.goto('http://localhost:4174/');
    await page.screenshot({ path: `docs/screenshots/phase1-start-${width}-${scheme}.png` });
    await page.getByRole('button', { name: 'Try the demo library' }).click();
    await page.screenshot({ path: `docs/screenshots/phase1-report-${width}-${scheme}.png` });
    await page.goto('http://localhost:4174/');
    await page.getByLabel('Library file').setInputFiles('tests/fixtures/library.csv');
    await page.screenshot({ path: `docs/screenshots/phase1-csv-${width}-${scheme}.png` });
    await page.close();
  }
}
await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
