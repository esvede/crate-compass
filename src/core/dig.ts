import { keyFromWheel, wheelNumber } from './keys';
import { isSameTrack, keyRelation } from './matcher';
import type { KeyRelationType } from './matcher';
import type { KeyCode, Track } from './types';

/**
 * Crate digging: you stand on one track, and everything that fits after it falls into five piles,
 * one per kind of jump on the wheel. This module is the whole rule set behind that screen, with no
 * DOM in it, so the counts a DJ reads on a pile header can be checked in a unit test.
 *
 * The harmonic part is not re-derived here: `keyRelation` from the matcher already names how two
 * keys relate, and a kind is just a name and a place for one of those relations.
 */

export type JumpKindId = 'same' | 'up' | 'boost' | 'relative' | 'down';

export interface JumpKind {
  id: JumpKindId;
  /** Short name on the pile header and the pill. */
  name: string;
  /** The mark in the pill's icon. */
  tag: string;
  /** One sentence: what this jump does to the music. */
  why: (from: KeyCode) => string;
  /** The key this jump lands in. */
  target: (from: KeyCode) => KeyCode;
}

const step = (from: KeyCode, steps: number): KeyCode => keyFromWheel(wheelNumber(from) + steps, from.mode);

export const JUMP_KINDS: readonly JumpKind[] = [
  {
    id: 'same',
    name: 'Same key',
    tag: '=',
    why: () => 'Same key: locks straight in, nothing clashes.',
    target: (from) => from,
  },
  {
    id: 'up',
    name: '+1 up',
    tag: '+1',
    why: () => 'One step clockwise: smooth, a touch brighter.',
    target: (from) => step(from, 1),
  },
  {
    id: 'boost',
    name: '+2 boost',
    tag: '+2',
    why: () => 'Two steps up: lifts the energy without a clash.',
    target: (from) => step(from, 2),
  },
  {
    id: 'relative',
    name: 'Relative',
    tag: 'rel',
    why: (from) =>
      from.mode === 'major' ? 'Major to its minor: same notes, deeper mood.' : 'Minor to its major: same notes, lighter mood.',
    target: (from) => keyFromWheel(wheelNumber(from), from.mode === 'minor' ? 'major' : 'minor'),
  },
  {
    id: 'down',
    name: '-1 down',
    tag: '-1',
    why: () => 'One step counter-clockwise: smooth, a touch darker.',
    target: (from) => step(from, -1),
  },
];

export const ALL_KIND_IDS: readonly JumpKindId[] = JUMP_KINDS.map((k) => k.id);

export function jumpKind(id: JumpKindId): JumpKind {
  return JUMP_KINDS.find((k) => k.id === id) as JumpKind;
}

/** Which pile a key relation belongs in. Null for the relations this screen leaves out on purpose. */
export function kindForRelation(type: KeyRelationType): JumpKindId | null {
  if (type === 'same') return 'same';
  if (type === 'step-up') return 'up';
  if (type === 'energy-boost') return 'boost';
  if (type === 'relative') return 'relative';
  if (type === 'step-down') return 'down';
  return null;
}

const SAMPLE_NAME =
  /^(noise|sine ?wave|siren|horn|snare ?\d*|clap|kick|cymbal|clash cymbal|rewind|riser|sweep|impact|short boom|boom|let's go|needle|vinyl stop)\b/i;

/** A sampler path: the folder a DJ keeps one-shots in, on either kind of slash. */
const SAMPLE_PATH = /[\\/](sampler|samples|one[-_ ]?shots?|fx)[\\/]/i;

/**
 * A one-shot or sample, not a track to mix into: no key, and then one of the usual signs (a sampler
 * folder, a name like SNARE9 or CLAP, or a running time of seconds). These sit in a collection next
 * to real tracks and would otherwise fill the library list, so the Dig screen hides them behind a
 * count. Missing a key and a BPM is not a sign on its own: a Discogs collection or a plain M3U
 * playlist has neither for any of its records, and those are all real music.
 */
export function isSampleTrack(track: Track): boolean {
  if (track.key) return false;
  if (track.source.path !== undefined && SAMPLE_PATH.test(track.source.path)) return true;
  if (SAMPLE_NAME.test(track.title)) return true;
  return track.durationSec !== undefined && track.durationSec > 0 && track.durationSec < 30;
}

export type TempoMode = 'in' | 'half' | 'double' | 'out' | 'unknown';

export interface TempoFit {
  /** BPM the next track is away from the current one, after any half or double reading. */
  delta: number | null;
  mode: TempoMode;
}

/** A tolerance this high means the DJ does not want the tempo to narrow anything down. */
export const ANY_TOLERANCE = 16;
/** A pile size this high means "show them all". */
export const ALL_PER_PILE = 20;

export const DEFAULT_TOLERANCE = 6;
export const DEFAULT_PER_PILE = 8;

/** How far the next track's tempo is from this one, allowing for a half or double time reading. */
export function tempoFit(fromBpm: number | undefined, toBpm: number | undefined, tolerance: number): TempoFit {
  if (fromBpm === undefined || toBpm === undefined) return { delta: null, mode: 'unknown' };
  const delta = Math.round((toBpm - fromBpm) * 10) / 10;
  if (tolerance >= ANY_TOLERANCE || Math.abs(delta) <= tolerance) return { delta, mode: 'in' };
  const halved = Math.round((toBpm * 2 - fromBpm) * 10) / 10;
  if (Math.abs(halved) <= tolerance) return { delta: halved, mode: 'half' };
  const doubled = Math.round((toBpm - fromBpm * 2) * 10) / 10;
  if (Math.abs(doubled) <= tolerance) return { delta: doubled, mode: 'double' };
  return { delta, mode: 'out' };
}

export function isInTempo(fit: TempoFit): boolean {
  return fit.mode === 'in' || fit.mode === 'half' || fit.mode === 'double';
}

export interface DigCard {
  track: Track;
  tempo: TempoFit;
}

export type TempoFilter = 'all' | 'in' | 'off';

export interface DigOptions {
  kinds: readonly JumpKindId[];
  tolerance: number;
  maxPerPile: number;
  tempoFilter: TempoFilter;
}

export interface Pile {
  kind: JumpKind;
  /** The key this pile holds, or null when the current track has no key. */
  key: KeyCode | null;
  all: DigCard[];
  inTempo: DigCard[];
  offTempo: DigCard[];
  /** The cards actually on the table, after the tempo filter and the per-pile cap. */
  shown: DigCard[];
  /** How many the cap left off. */
  hidden: number;
}

function byTempoThenTitle(a: DigCard, b: DigCard): number {
  const da = a.tempo.delta === null ? 999 : Math.abs(a.tempo.delta);
  const db = b.tempo.delta === null ? 999 : Math.abs(b.tempo.delta);
  return da - db || a.track.title.localeCompare(b.track.title);
}

/**
 * The five piles around the current track. One pass over the library: every track that has a key
 * relation to the current one lands in the pile of that relation, with its tempo measured.
 */
export function buildPiles(current: Track | null, tracks: readonly Track[], options: DigOptions): Pile[] {
  const kinds = JUMP_KINDS.filter((k) => options.kinds.includes(k.id));
  const buckets = new Map<JumpKindId, DigCard[]>(kinds.map((k) => [k.id, []]));
  const from = current?.key;
  if (current && from) {
    for (const track of tracks) {
      if (!track.key || isSampleTrack(track) || isSameTrack(current, track)) continue;
      const relation = keyRelation(from, track.key);
      if (!relation) continue;
      const kindId = kindForRelation(relation.type);
      if (kindId === null) continue;
      const bucket = buckets.get(kindId);
      if (!bucket) continue;
      bucket.push({ track, tempo: tempoFit(current.bpm, track.bpm, options.tolerance) });
    }
  }
  return kinds.map((kind) => {
    const all = (buckets.get(kind.id) as DigCard[]).sort(byTempoThenTitle);
    const inTempo = all.filter((c) => isInTempo(c.tempo));
    const offTempo = all.filter((c) => !isInTempo(c.tempo));
    const picked = options.tempoFilter === 'in' ? inTempo : options.tempoFilter === 'off' ? offTempo : inTempo.concat(offTempo);
    const cap = options.maxPerPile >= ALL_PER_PILE ? picked.length : options.maxPerPile;
    return {
      kind,
      key: from ? kind.target(from) : null,
      all,
      inTempo,
      offTempo,
      shown: picked.slice(0, cap),
      hidden: Math.max(0, picked.length - cap),
    };
  });
}
