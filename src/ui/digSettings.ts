import { ALL_KIND_IDS, ALL_PER_PILE, DEFAULT_PER_PILE } from '../core/dig';
import type { JumpKindId } from '../core/dig';

/**
 * What the DJ set on the Dig screen: which jumps they want to see, how deep a pile goes and whether
 * they play without key lock. How strict the tempo is, is the pitch range in the header: one setting
 * for every screen. These describe a habit, not a library, so they outlive the import and a reload.
 * localStorage, not the IndexedDB store the library sits in: this is a handful of numbers that the
 * first render needs synchronously, and "Clear my data" wipes it along with the rest.
 */
export const DIG_SETTINGS_KEY = 'crate-compass.dig';

export interface DigSettings {
  kinds: JumpKindId[];
  /** 2 to 20 cards; 20 means all of them. */
  maxPerPile: number;
  /** Playing without key lock: the pitch fader moves the key too, and the piles follow it. */
  noKeyLock: boolean;
}

export const DEFAULT_DIG_SETTINGS: DigSettings = {
  kinds: [...ALL_KIND_IDS],
  maxPerPile: DEFAULT_PER_PILE,
  noKeyLock: false,
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function loadDigSettings(): DigSettings {
  try {
    const raw = globalThis.localStorage?.getItem(DIG_SETTINGS_KEY);
    if (raw === null || raw === undefined) return { ...DEFAULT_DIG_SETTINGS, kinds: [...ALL_KIND_IDS] };
    const saved = JSON.parse(raw) as Partial<DigSettings>;
    const kinds = Array.isArray(saved.kinds) ? ALL_KIND_IDS.filter((id) => saved.kinds?.includes(id)) : [];
    return {
      kinds: kinds.length > 0 ? [...kinds] : [...ALL_KIND_IDS],
      maxPerPile: clamp(Math.round(Number(saved.maxPerPile ?? DEFAULT_PER_PILE)) || DEFAULT_PER_PILE, 2, ALL_PER_PILE),
      noKeyLock: saved.noKeyLock === true,
    };
  } catch {
    // A browser with storage switched off still gets a working screen, just no memory.
    return { ...DEFAULT_DIG_SETTINGS, kinds: [...ALL_KIND_IDS] };
  }
}

export function saveDigSettings(settings: DigSettings): void {
  try {
    globalThis.localStorage?.setItem(DIG_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Nothing to do: the screen works, it just will not remember.
  }
}

/** Whether the DJ hid the first-run tips for good. They stay one tap away behind the "?" button. */
export const TIPS_KEY = 'crate-compass.tips';

export function loadTipsHidden(): boolean {
  try {
    return globalThis.localStorage?.getItem(TIPS_KEY) === 'hidden';
  } catch {
    return false;
  }
}

export function saveTipsHidden(hidden: boolean): void {
  try {
    if (hidden) globalThis.localStorage?.setItem(TIPS_KEY, 'hidden');
    else globalThis.localStorage?.removeItem(TIPS_KEY);
  } catch {
    // The tips come back next visit; nothing breaks.
  }
}
