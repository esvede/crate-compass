import { matchTracks } from './matcher';
import type { Match, MatchOptions } from './matcher';
import type { DjSet, SetItem, Track } from './types';

/** One transition per consecutive pair of tracks actually found in the library. */
export interface SetTransition {
  /** Position of `from` in the set; `to` sits at `index + 1`. */
  index: number;
  from: Track;
  to: Track;
  /** Null when the keys do not fit together at all, not even with a pitch change. */
  match: Match | null;
}

function resolveTracks(items: readonly SetItem[], tracksById: ReadonlyMap<string, Track>): Track[] {
  const out: Track[] = [];
  for (const item of items) {
    const track = tracksById.get(item.trackId);
    if (track) out.push(track);
  }
  return out;
}

export function setTransitions(
  items: readonly SetItem[],
  tracksById: ReadonlyMap<string, Track>,
  options: MatchOptions = {},
): SetTransition[] {
  const tracks = resolveTracks(items, tracksById);
  const out: SetTransition[] = [];
  for (let i = 0; i < tracks.length - 1; i++) {
    const from = tracks[i] as Track;
    const to = tracks[i + 1] as Track;
    out.push({ index: i, from, to, match: matchTracks(from, to, options) });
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
