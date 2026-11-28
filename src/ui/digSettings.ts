import { ALL_KIND_IDS, ALL_PER_PILE, ANY_TOLERANCE, DEFAULT_PER_PILE, DEFAULT_TOLERANCE } from '../core/dig';
import type { JumpKindId } from '../core/dig';

/**
 * What the DJ set on the Dig screen: which jumps they want to see, how strict the tempo is and how
 * deep a pile goes. These describe a habit, not a library, so they outlive the import and a reload.
 * localStorage, not the IndexedDB store the library sits in: this is a handful of numbers that the
 * first render needs synchronously, and "Clear my data" wipes it along with the rest.
 */
export const DIG_SETTINGS_KEY = 'crate-compass.dig';

export interface DigSettings {
  kinds: JumpKindId[];
  /** 0 to 16 BPM; 16 means the tempo narrows nothing down. */
  tolerance: number;
  /** 2 to 20 cards; 20 means all of them. */
  maxPerPile: number;
  /** Playing without key lock: the pitch fader moves the key too, and the piles follow it. */
  noKeyLock: boolean;
}

export const DEFAULT_DIG_SETTINGS: DigSettings = {
  kinds: [...ALL_KIND_IDS],
  tolerance: DEFAULT_TOLERANCE,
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
      tolerance: clamp(Math.round(Number(saved.tolerance ?? DEFAULT_TOLERANCE)) || 0, 0, ANY_TOLERANCE),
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
