import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { waitForStored } from './persisted';

/**
 * The offline page, "Crate Compass.html", opened from disk the way a DJ opens it: a file:// address, no server, and the
 * network shut. The page sets a policy that refuses every outside request, and these tests count the requests too:
 * the number that leaves the page must be zero.
 */
const pagePath = fileURLToPath(new URL('../dist-offline/Crate Compass.html', import.meta.url));
const pageUrl = pathToFileURL(pagePath).href;
const fixture = (name: string): string => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));

interface Trace {
  outside: string[];
  problems: string[];
}

/** Starts counting everything that would reach a network, and everything the page reports as an error. */
async function watch(page: Page): Promise<Trace> {
  const trace: Trace = { outside: [], problems: [] };
  await page.context().setOffline(true);
  await page.context().route(/^https?:/, (route) => {
    trace.outside.push(route.request().url());
    return route.abort();
  });
  page.on('request', (request) => {
    if (!/^(file|data|blob):/.test(request.url())) trace.outside.push(request.url());
  });
  page.on('pageerror', (error) => trace.problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') trace.problems.push(`console: ${message.text()}`);
  });
  return trace;
}

test.beforeAll(() => {
  expect(existsSync(pagePath), 'run "npm run build:offline" first').toBe(true);
});

test('opens from disk with the network shut, loads the demo and digs, with no request leaving the page', async ({ page }) => {
  const trace = await watch(page);
  await page.goto(pageUrl);
  await expect(page.getByRole('heading', { name: 'Crate Compass' })).toBeVisible();
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();

  await page.locator('.picker-row').nth(2).click();
  await expect(page.locator('.dig-col[data-pile="same"] .dig-col-count')).toContainText('in tempo of');
  const cards = await page.locator('.dig-card-title').count();
  expect(cards).toBeGreaterThan(0);

  // The typefaces came with the page: both families are loaded from the data inside it.
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family);
  });
  expect(fonts.join(' ')).toContain('Archivo');

  expect(trace.outside).toEqual([]);
  expect(trace.problems).toEqual([]);
});

test('imports a rekordbox XML and a CSV through the worker', async ({ page }) => {
  const trace = await watch(page);
  await page.goto(pageUrl);

  await page.getByLabel('Library file').setInputFiles(fixture('rekordbox.xml'));
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(page.getByText('Import report: rekordbox XML')).toBeVisible();
  await expect(page.locator('tbody tr').first().locator('td.key')).toHaveText('8A');

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Clear my data' }).click();
  await page.getByLabel('Library file').setInputFiles(fixture('dig.csv'));
  await expect(page.getByRole('heading', { name: 'Check the columns' })).toBeVisible();
  await page.getByRole('button', { name: /Import 12 rows/ }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('button', { name: /Anchor/ }).first().click();
  await expect(page.locator('.dig-now-title')).toHaveText('Anchor');
  await expect(page.locator('.dig-col[data-pile="same"] .dig-col-count')).toHaveText('2 in tempo of 3');

  expect(trace.outside).toEqual([]);
  expect(trace.problems).toEqual([]);
});

test('a library and a saved set are still there after a reload', async ({ page }) => {
  const trace = await watch(page);
  await page.goto(pageUrl);
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
  await page.getByRole('tab', { name: 'Set builder' }).click();
  const adder = page.getByLabel('Search title or artist');
  for (let i = 0; i < 3; i++) {
    await adder.fill('a');
    await page.locator('.set-builder .picker-row').nth(i).click();
  }
  await expect(page.locator('.set-row')).toHaveCount(3);
  const titles = await page.locator('.set-row').allInnerTexts();

  await waitForStored(page, 'library');
  await waitForSetOf(page, 3);

  await page.reload();
  await page.getByRole('tab', { name: 'Set builder' }).click();
  await expect(page.locator('.set-row')).toHaveCount(3);
  expect(await page.locator('.set-row').allInnerTexts()).toEqual(titles);

  expect(trace.outside).toEqual([]);
  expect(trace.problems).toEqual([]);
});

/** The set is written in the background: wait until the stored record has all its items, as a reload sooner would cancel the write. */
async function waitForSetOf(page: Page, items: number): Promise<void> {
  await page.waitForFunction(
    (count: number) =>
      new Promise<boolean>((resolve) => {
        const open = indexedDB.open('crate-compass');
        open.onerror = () => resolve(false);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('sets')) {
            db.close();
            resolve(false);
            return;
          }
          const all = db.transaction('sets', 'readonly').objectStore('sets').getAll();
          all.onsuccess = () => {
            db.close();
            resolve((all.result as { items: unknown[] }[]).some((set) => set.items.length === count));
          };
          all.onerror = () => {
            db.close();
            resolve(false);
          };
        };
      }),
    items,
  );
}

test('says so, calmly, when the browser will not keep data, and still works for the session', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined });
  });
  await page.goto(pageUrl);
  await expect(page.getByText('This browser will not keep your library for this page')).toBeVisible();
  await page.getByRole('button', { name: 'Try the demo library' }).click();
  await expect(page.locator('.dig-stage')).toBeVisible();
});
