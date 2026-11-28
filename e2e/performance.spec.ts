import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Phase 2's "done when" asks for scroll and hover to stay smooth on the 10,000-track demo. The
 * interval between animation frames is not a usable signal for that: at a steady 60 Hz it sits
 * near 16.7 ms whether the main thread did 1 ms or 15 ms of work that frame, so it cannot tell a
 * calm frame from one that is merely not yet janky. The `longtask` performance entry reports the
 * thing that actually matters: a single piece of main-thread work (a script task, a style or
 * layout pass) that ran long enough to risk a dropped frame or a late input response, each with
 * its own duration. This collects those for the duration of an interaction, the same signal a
 * Playwright trace would show, without parsing a trace file.
 */
async function measureLongTasks(page: Page, during: () => Promise<void>): Promise<number[]> {
  await page.evaluate(() => {
    const tasks: number[] = [];
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) tasks.push(entry.duration);
    });
    observer.observe({ entryTypes: ['longtask'] });
    (window as unknown as { __longTasks: number[]; __longTaskObserver: PerformanceObserver }).__longTasks = tasks;
    (window as unknown as { __longTaskObserver: PerformanceObserver }).__longTaskObserver = observer;
  });
  await during();
  // Long task entries can arrive a little after the work finishes: give the observer a moment to flush.
  await page.waitForTimeout(100);
  return page.evaluate(() => (window as unknown as { __longTasks: number[] }).__longTasks);
}

function genRekordboxXml(count: number): string {
  const genres = ['House', 'Techno', 'Trance', 'Drum & Bass', 'Downtempo'];
  const keys = ['8A', '9A', '8B', '1A', '2A'];
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0">\n<COLLECTION Entries="${count}">\n`;
  for (let i = 0; i < count; i++) {
    const bpm = (110 + (i % 40)).toFixed(2);
    out += `<TRACK TrackID="${i + 1}" Name="Track ${i}" Artist="Artist ${i % 500}" Genre="${genres[i % genres.length]}" TotalTime="300" AverageBpm="${bpm}" Tonality="${keys[i % keys.length]}" Location="file://localhost/t${i}.mp3"/>\n`;
  }
  return `${out}</COLLECTION>\n</DJ_PLAYLISTS>\n`;
}

test('imports a 10,000-track rekordbox XML with the Dig screen up under 2s, tab responsive throughout', async ({ page }) => {
  await page.goto('/');
  const xml = genRekordboxXml(10000);

  const start = Date.now();
  const longTasks = await measureLongTasks(page, async () => {
    await page.getByLabel('Library file').setInputFiles({ name: 'big.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) });
    await expect(page.locator('.dig-stage')).toBeVisible({ timeout: 10000 });
  });
  const elapsedMs = Date.now() - start;

  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.locator('.stat').filter({ hasText: 'Tracks' }).locator('dd')).toHaveText('10,000');
  // Budget raised from 1.5s when the Dig board replaced the import report as the screen an import
  // lands on: it draws the whole library, not the first 25 rows of it. Measured on its own this
  // import takes well under the old budget; the margin is for the five other browsers the suite
  // runs beside it.
  expect(elapsedMs).toBeLessThan(2000);
  // A worker does the parsing; no single main-thread task should freeze the page for seconds.
  expect(longTasks.length === 0 ? 0 : Math.max(...longTasks)).toBeLessThan(500);
});

test('scrolling and hovering the 10,000-track library view does not block the main thread', async ({ page }) => {
  await page.goto('/?demoCount=10000');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Library' }).click();
  const list = page.locator('.virtual-list');
  await expect(list).toBeVisible();

  const scrollTasks = await measureLongTasks(page, async () => {
    for (let i = 0; i < 20; i++) {
      await list.evaluate((el, step) => {
        el.scrollTop += step;
      }, 400);
      await page.waitForTimeout(16);
    }
  });
  // A long task is 50 ms or more of uninterrupted main-thread work: well past the budget for one
  // frame at 60 Hz, so scrolling a virtualised list (a handful of rows re-rendered per step) must
  // not produce any.
  expect(scrollTasks).toHaveLength(0);

  const rows = page.locator('.grid-row.selectable');
  const hoverTasks = await measureLongTasks(page, async () => {
    const count = Math.min(10, await rows.count());
    for (let i = 0; i < count; i++) await rows.nth(i).hover();
  });
  expect(hoverTasks).toHaveLength(0);
});

test('the key wheel stays the same shape at 50 and at 10,000 tracks', async ({ page }) => {
  await page.goto('/?demoCount=50');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Key wheel' }).click();
  const segmentCountSmall = await page.locator('.wheel-segment').count();

  // The 50-track library just built now persists: clear it so the next load starts fresh again.
  await page.evaluate(() => indexedDB.deleteDatabase('crate-compass'));
  await page.goto('/?demoCount=10000');
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Key wheel' }).click();
  const segmentCountLarge = await page.locator('.wheel-segment').count();

  // The wheel draws at the level of the 24 keys, not of individual tracks or track pairs, so its
  // element count does not grow with the library.
  expect(segmentCountSmall).toBe(24);
  expect(segmentCountLarge).toBe(24);
});
