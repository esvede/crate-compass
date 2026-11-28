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
    // The demo library just built now persists: clear it so the reload shows the start screen again.
    await page.evaluate(() => globalThis.indexedDB.deleteDatabase('crate-compass'));
    await page.goto('http://localhost:4174/');
    await page.getByLabel('Library file').setInputFiles('tests/fixtures/library.csv');
    await page.screenshot({ path: `docs/screenshots/phase1-csv-${width}-${scheme}.png` });
    await page.close();
  }
}

// Phase 2: library view, next track panel and the key wheel, at 1920, 1366 and 390, both themes.
for (const scheme of ['dark', 'light']) {
  for (const [width, height] of [[1920, 1080], [1366, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 2 });
    await page.goto('http://localhost:4174/');
    await page.getByRole('button', { name: 'Try the demo library' }).click();
    await page.getByRole('heading', { name: 'Demo library' }).waitFor();

    await page.getByRole('tab', { name: 'Library' }).click();
    await page.screenshot({ path: `docs/screenshots/phase2-library-${width}-${scheme}.png` });

    await page.locator('.grid-row.selectable').first().click();
    await page.screenshot({ path: `docs/screenshots/phase2-next-track-${width}-${scheme}.png` });

    await page.getByRole('tab', { name: 'Key wheel' }).click();
    await page.screenshot({ path: `docs/screenshots/phase2-wheel-${width}-${scheme}.png` });

    await page.close();
  }
}

// Phase 3: the set builder (added tracks, transitions, energy curve, bridge tool, health check,
// export), at 1920, 1366 and 390, both themes.
for (const scheme of ['dark', 'light']) {
  for (const [width, height] of [[1920, 1080], [1366, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 2 });
    await page.goto('http://localhost:4174/');
    await page.getByRole('button', { name: 'Try the demo library' }).click();
    await page.getByRole('heading', { name: 'Demo library' }).waitFor();
    await page.getByRole('tab', { name: 'Set builder' }).click();

    const adder = page.getByLabel('Add a track');
    for (let i = 0; i < 4; i++) {
      await adder.fill('a');
      await page.locator('.set-builder .pick-list button').nth(i).click();
    }
    await page.screenshot({ path: `docs/screenshots/phase3-set-builder-${width}-${scheme}.png` });

    await page.close();
  }
}

// Phase 4: the records view (vinyl grouped by record) and no key lock on the next track panel, at
// 1920, 1366 and 390, both themes.
for (const scheme of ['dark', 'light']) {
  for (const [width, height] of [[1920, 1080], [1366, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 2 });
    await page.goto('http://localhost:4174/');
    await page.getByRole('button', { name: 'Try the demo library' }).click();
    await page.getByRole('heading', { name: 'Demo library' }).waitFor();

    await page.getByRole('tab', { name: 'Records' }).click();
    await page.screenshot({ path: `docs/screenshots/phase4-records-${width}-${scheme}.png` });

    await page.getByRole('tab', { name: 'Next track' }).click();
    await page.getByLabel('Find a track').fill('a');
    await page.locator('.pick-list button').first().click();
    await page.getByRole('button', { name: 'No key lock' }).click();
    await page.getByLabel('Pitch change, without key lock').fill('6');
    await page.screenshot({ path: `docs/screenshots/phase4-no-key-lock-${width}-${scheme}.png` });

    await page.close();
  }
}

await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
