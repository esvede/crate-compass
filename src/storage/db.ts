import type { DjSet, Library } from '../core/types';

/**
 * The imported library and the sets built from it live in IndexedDB, so reloading the page (or
 * coming back tomorrow) does not lose them. Nothing here ever leaves the browser.
 */
const DB_NAME = 'crate-compass';
const DB_VERSION = 2;
const LIBRARY_STORE = 'library';
const SETS_STORE = 'sets';
const SETTINGS_STORE = 'settings';
const CURRENT_LIBRARY_KEY = 'current';
const CURRENT_SETTINGS_KEY = 'current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LIBRARY_STORE)) db.createObjectStore(LIBRARY_STORE);
      if (!db.objectStoreNames.contains(SETS_STORE)) db.createObjectStore(SETS_STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) db.createObjectStore(SETTINGS_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error as Error);
  });
}

/** Whether this browser lets the page keep data at all: a private window or blocked site data says no, and the app says so. */
export async function canStoreData(): Promise<boolean> {
  try {
    (await openDb()).close();
    return true;
  } catch {
    return false;
  }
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

/** The few choices a DJ makes about their own gear, not about one library: they outlive an import. */
export interface Settings {
  notation?: string;
  pitchRange?: number;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await withStore(SETTINGS_STORE, 'readwrite', (store) => store.put(settings, CURRENT_SETTINGS_KEY));
}

export async function loadSettings(): Promise<Settings | null> {
  const result = await withStore<Settings | undefined>(SETTINGS_STORE, 'readonly', (store) => store.get(CURRENT_SETTINGS_KEY));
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

/** Everything the "Clear my data" control removes: the imported library, every saved set and the settings. */
export async function clearAll(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([LIBRARY_STORE, SETS_STORE, SETTINGS_STORE], 'readwrite');
      tx.objectStore(LIBRARY_STORE).clear();
      tx.objectStore(SETS_STORE).clear();
      tx.objectStore(SETTINGS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error as Error);
    });
  } finally {
    db.close();
  }
}
