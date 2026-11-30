import { wheelNumber } from './keys';
import { keyRelation } from './matcher';
import type { KeyRelation } from './matcher';
import type { KeyCode, Track } from './types';

/**
 * Layout and aggregation for the key wheel. The old wheel drew one line per compatible key pair,
 * which becomes a cable mess at library scale. Here the wheel works at the level of the 24 keys,
 * not of individual track pairs: one arc per key-to-key relation, its weight standing in for how
 * many tracks it could connect. That keeps the cost independent of library size (one pass over the
 * tracks to count, then a fixed 24x24 pass over the keys) and the drawing calm at any scale.
 */

export function keyId(key: KeyCode): string {
  return `${key.tonic}-${key.mode}`;
}

export const ALL_KEYS: readonly KeyCode[] = (() => {
  const out: KeyCode[] = [];
  for (const mode of ['minor', 'major'] as const) {
    for (let tonic = 0; tonic < 12; tonic++) out.push({ tonic, mode });
  }
  return out;
})();

export interface KeyConnection {
  a: KeyCode;
  b: KeyCode;
  relation: KeyRelation;
  /** Sum of the track counts of both keys: how many tracks this arc could connect. */
  weight: number;
}

export interface WheelData {
  /** Track count per key, keyed by keyId(). Every one of the 24 keys has an entry. */
  counts: Map<string, number>;
  /** One entry per unordered pair of distinct keys with a relation and at least one track on each side, heaviest first. */
  connections: KeyConnection[];
}

/** Count tracks per key and the relations between keys that actually hold tracks. */
export function buildWheelData(tracks: readonly Track[]): WheelData {
  const counts = new Map<string, number>();
  for (const key of ALL_KEYS) counts.set(keyId(key), 0);
  for (const t of tracks) {
    if (!t.key) continue;
    const id = keyId(t.key);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const connections: KeyConnection[] = [];
  for (let i = 0; i < ALL_KEYS.length; i++) {
    for (let j = i + 1; j < ALL_KEYS.length; j++) {
      const a = ALL_KEYS[i] as KeyCode;
      const b = ALL_KEYS[j] as KeyCode;
      const countA = counts.get(keyId(a)) ?? 0;
      const countB = counts.get(keyId(b)) ?? 0;
      if (countA === 0 || countB === 0) continue;
      const relation = keyRelation(a, b) ?? keyRelation(b, a);
      if (!relation) continue;
      connections.push({ a, b, relation, weight: countA + countB });
    }
  }
  connections.sort((x, y) => y.weight - x.weight);
  return { counts, connections };
}

/** The best few keys this one mixes into, for a selected track. Only keys with tracks in them. */
export function bestConnections(
  from: KeyCode,
  counts: Map<string, number>,
  limit = 5,
): { key: KeyCode; relation: KeyRelation }[] {
  const out: { key: KeyCode; relation: KeyRelation }[] = [];
  for (const key of ALL_KEYS) {
    if (key.tonic === from.tonic && key.mode === from.mode) continue;
    if ((counts.get(keyId(key)) ?? 0) === 0) continue;
    const relation = keyRelation(from, key);
    if (relation) out.push({ key, relation });
  }
  return out.sort((p, q) => q.relation.score - p.relation.score).slice(0, limit);
}

export interface WheelLayout {
  center: number;
  innerR: number;
  outerR: number;
}

/**
 * How far a key's wedge reaches inward and outward from the ring its label sits on. The room outside the label
 * belongs to the bar (the tick) of the key: a label of eight characters in the wheel's type reaches about 27 units
 * to either side of its ring where the wheel is at its widest (three and nine o'clock), so a bar that starts 31
 * units out never runs under a label, and the wedge of the inner ring ends where the wedge of the outer ring begins.
 */
export const BAND_IN = 28;
export const BAND_OUT = 45;

/** A tick's radial length at weight 0 and at weight 1 (weight is a key's track count over the
 * library's busiest key). Never zero: an empty key still reads as a key, just a bare sliver. The longest bar
 * ends 31 units out from the ring, beyond the reach of the widest label. */
const TICK_MIN = 3;
const TICK_MAX = BAND_OUT - 31;

const ringRadius = (mode: KeyCode['mode'], layout: WheelLayout): number => (mode === 'minor' ? layout.innerR : layout.outerR);

function segmentAngles(key: KeyCode): { start: number; end: number; mid: number } {
  const n = wheelNumber(key);
  const step = (Math.PI * 2) / 12;
  const mid = (n - 1) * step - Math.PI / 2;
  return { start: mid - step / 2, end: mid + step / 2, mid };
}

/** Centre point of a key's segment, for drawing a connection to or from it. */
export function keyPoint(key: KeyCode, layout: WheelLayout): { x: number; y: number } {
  const { mid } = segmentAngles(key);
  const r = ringRadius(key.mode, layout);
  return { x: layout.center + r * Math.cos(mid), y: layout.center + r * Math.sin(mid) };
}

function wedgePath(layout: WheelLayout, start: number, end: number, rInner: number, rOuter: number): string {
  const at = (radius: number, angle: number): string => `${layout.center + radius * Math.cos(angle)} ${layout.center + radius * Math.sin(angle)}`;
  return [
    `M ${at(rInner, start)}`,
    `L ${at(rOuter, start)}`,
    `A ${rOuter} ${rOuter} 0 0 1 ${at(rOuter, end)}`,
    `L ${at(rInner, end)}`,
    `A ${rInner} ${rInner} 0 0 0 ${at(rInner, start)}`,
    'Z',
  ].join(' ');
}

/** SVG path for the full wedge of one key's segment: a transparent click and focus target the size
 * of its whole band, centred on its ring radius. The visible mark for a key is drawn by tickPath. */
export function segmentPath(key: KeyCode, layout: WheelLayout, bandIn = BAND_IN, bandOut = BAND_OUT): string {
  const { start, end } = segmentAngles(key);
  const r = ringRadius(key.mode, layout);
  return wedgePath(layout, start, end, r - bandIn, r + bandOut);
}

/**
 * SVG path for a key's tick: a thin arc flush with the outer edge of its band, whose radial length
 * stands in for how many tracks sit in that key. This is what makes the wheel read as a ring of 24
 * keys rather than a filled disc or (once a track is selected) a star of lines through the centre:
 * only this sliver per key carries weight, and the label in the middle of the band is never covered.
 */
export function tickPath(key: KeyCode, layout: WheelLayout, weight: number): string {
  const { start, end } = segmentAngles(key);
  const r = ringRadius(key.mode, layout);
  const outer = r + BAND_OUT;
  const length = TICK_MIN + (TICK_MAX - TICK_MIN) * Math.max(0, Math.min(1, weight));
  return wedgePath(layout, start + 0.02, end - 0.02, outer - length, outer);
}

/** A gentle curve between two key points, so arcs through the centre do not overlap the hub. */
export function connectionPath(a: KeyCode, b: KeyCode, layout: WheelLayout): string {
  const pa = keyPoint(a, layout);
  const pb = keyPoint(b, layout);
  const mx = (pa.x + pb.x) / 2;
  const my = (pa.y + pb.y) / 2;
  // Pull the midpoint a little further from the centre than the straight line would, so same-ring
  // arcs bow outward instead of cutting across the hub.
  const dx = mx - layout.center;
  const dy = my - layout.center;
  const dist = Math.hypot(dx, dy) || 1;
  const pull = 1 + 10 / dist;
  const cx = layout.center + dx * pull;
  const cy = layout.center + dy * pull;
  return `M ${pa.x} ${pa.y} Q ${cx} ${cy} ${pb.x} ${pb.y}`;
}
