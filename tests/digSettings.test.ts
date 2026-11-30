import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL_PER_PILE, DEFAULT_PER_PILE } from '../src/core/dig';
import { DIG_SETTINGS_KEY, loadDigSettings, saveDigSettings } from '../src/ui/digSettings';

/** A localStorage that lives in a Map, since the unit tests run in node. */
function stubStorage(initial: Record<string, string> = {}): void {
  const store = new Map(Object.entries(initial));
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
}

describe('the Dig settings', () => {
  beforeEach(() => stubStorage());
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('start at ten cards per column', () => {
    expect(DEFAULT_PER_PILE).toBe(10);
    expect(loadDigSettings().maxPerPile).toBe(10);
  });

  it('move a depth of 8 saved before the columns to the new default, and keep a later choice', () => {
    stubStorage({ [DIG_SETTINGS_KEY]: JSON.stringify({ kinds: ['same'], maxPerPile: 8, noKeyLock: false }) });
    expect(loadDigSettings().maxPerPile).toBe(10);
    // Saved by this version, 8 is a choice and stays.
    saveDigSettings({ ...loadDigSettings(), maxPerPile: 8 });
    expect(loadDigSettings().maxPerPile).toBe(8);
  });

  it('keeps "all" and clamps nonsense', () => {
    saveDigSettings({ ...loadDigSettings(), maxPerPile: ALL_PER_PILE });
    expect(loadDigSettings().maxPerPile).toBe(ALL_PER_PILE);
    stubStorage({ [DIG_SETTINGS_KEY]: JSON.stringify({ maxPerPile: 999, v: 2 }) });
    expect(loadDigSettings().maxPerPile).toBe(ALL_PER_PILE);
  });
});
