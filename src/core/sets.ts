import { matchTracks } from './matcher';
import type { Match, MatchOptions } from './matcher';
import type { DjSet, SetItem, Track } from './types';

/** One transition per consecutive pair of items in the set, at the same index as the item itself. */
export interface SetTransition {
  /** Position of `from` in the set; `to` sits at `index + 1`. */
  index: number;
  /** Null when this item's track id is no longer in the library (for example after a re-import). */
  from: Track | null;
  to: Track | null;
  /** Null when either side is missing, or when the keys do not fit even with a pitch change. */
  match: Match | null;
}

/**
 * Indexed exactly like `items`: a missing track leaves a null hole instead of shifting every
 * transition after it. Dropping missing items first would make `transitions[i]` describe a
 * different pair than `items[i]` and `items[i + 1]` render.
 */
export function setTransitions(
  items: readonly SetItem[],
  tracksById: ReadonlyMap<string, Track>,
  options: MatchOptions = {},
): SetTransition[] {
  const out: SetTransition[] = [];
  for (let i = 0; i < items.length - 1; i++) {
    const from = tracksById.get((items[i] as SetItem).trackId) ?? null;
    const to = tracksById.get((items[i + 1] as SetItem).trackId) ?? null;
    out.push({ index: i, from, to, match: from && to ? matchTracks(from, to, options) : null });
  }
  return out;
}

export interface EnergyPoint {
  trackId: string;
  /** Null when the track has no energy rating. */
  energy: number | null;
}

/** The energy of every track in the set, in order, for drawing a curve over the set. */
export function energyCurve(items: readonly SetItem[], tracksById: ReadonlyMap<string, Track>): EnergyPoint[] {
  return items.map((item) => ({ trackId: item.trackId, energy: tracksById.get(item.trackId)?.energy ?? null }));
}

export function addTrack(set: DjSet, trackId: string): DjSet {
  return { ...set, items: [...set.items, { trackId }] };
}

export function removeAt(set: DjSet, index: number): DjSet {
  return { ...set, items: set.items.filter((_, i) => i !== index) };
}

/** Move the item at `from` to sit at `to` (both indexes into the set as it is now). */
export function moveItem(set: DjSet, from: number, to: number): DjSet {
  if (from === to || from < 0 || from >= set.items.length) return set;
  const items = [...set.items];
  const [item] = items.splice(from, 1);
  if (!item) return set;
  items.splice(Math.max(0, Math.min(items.length, to)), 0, item);
  return { ...set, items };
}

/** Put a track into the set at `index` (clamped to the ends); the rest move down. */
export function insertTrack(set: DjSet, trackId: string, index: number): DjSet {
  const at = Math.max(0, Math.min(set.items.length, index));
  const items = [...set.items];
  items.splice(at, 0, { trackId });
  return { ...set, items };
}
