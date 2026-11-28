import type { Page } from '@playwright/test';

/**
 * Wait until a record has actually reached IndexedDB. The app writes in the background while the
 * screen draws; a reload before that write lands would cancel it, and the test would be measuring
 * the race rather than whether the app remembers.
 */
export async function waitForStored(page: Page, store: 'library' | 'settings' | 'sets', key = 'current'): Promise<void> {
  await page.waitForFunction(
    ([storeName, recordKey]: [string, string]) =>
      new Promise<boolean>((resolve) => {
        const open = indexedDB.open('crate-compass');
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.close();
            resolve(false);
            return;
          }
          const get = db.transaction(storeName, 'readonly').objectStore(storeName).get(recordKey);
          get.onsuccess = () => {
            db.close();
            resolve(get.result !== undefined);
          };
          get.onerror = () => {
            db.close();
            resolve(false);
          };
        };
        open.onerror = () => resolve(false);
      }),
    [store, key] as [string, string],
  );
}
