import type { DjSet, Library } from '../core/types';

/**
 * The imported library and the sets built from it live in IndexedDB, so reloading the page (or
 * coming back tomorrow) does not lose them. Nothing here ever leaves the browser.
 */
const DB_NAME = 'crate-compass';
const DB_VERSION = 1;
const LIBRARY_STORE = 'library';
const SETS_STORE = 'sets';
const CURRENT_LIBRARY_KEY = 'current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LIBRARY_STORE)) db.createObjectStore(LIBRARY_STORE);
      if (!db.objectStoreNames.contains(SETS_STORE)) db.createObjectStore(SETS_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error as Error);
  });
}

async function withStore<T>(storeName: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = run(tx.objectStore(storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error as Error);
    });
  } finally {
    db.close();
  }
}

export async function saveLibrary(library: Library): Promise<void> {
  await withStore(LIBRARY_STORE, 'readwrite', (store) => store.put(library, CURRENT_LIBRARY_KEY));
}

export async function loadLibrary(): Promise<Library | null> {
  const result = await withStore<Library | undefined>(LIBRARY_STORE, 'readonly', (store) => store.get(CURRENT_LIBRARY_KEY));
  return result ?? null;
}

export async function saveSets(sets: readonly DjSet[]): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SETS_STORE, 'readwrite');
      const store = tx.objectStore(SETS_STORE);
      store.clear();
      for (const set of sets) store.put(set);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error as Error);
    });
  } finally {
    db.close();
  }
}

export async function loadSets(): Promise<DjSet[]> {
  const result = await withStore<DjSet[]>(SETS_STORE, 'readonly', (store) => store.getAll());
  return result ?? [];
}

/** Everything the "Clear my data" control removes: the imported library and every saved set. */
export async function clearAll(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([LIBRARY_STORE, SETS_STORE], 'readwrite');
      tx.objectStore(LIBRARY_STORE).clear();
      tx.objectStore(SETS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error as Error);
    });
  } finally {
    db.close();
  }
}
