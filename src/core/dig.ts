import { keyFromWheel, wheelNumber } from './keys';
import { isSameTrack, keyRelation } from './matcher';
import type { KeyRelationType } from './matcher';
import { compareBpm } from './pitch';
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

/**
 * How the next track's tempo fits, in the one unit a DJ moves: the pitch on their own fader. The
 * same rule the matcher and the router use (`compareBpm` against the pitch range in the header), so
 * "in tempo" means the same thing on every screen: the fader reaches it.
 */
export interface TempoFit {
  /** Pitch in percent on the next track that runs it with this one, one decimal; null without a BPM. */
  pitch: number | null;
  /** 'half' and 'double': the next track runs at half or double the tempo once pitched. */
  mode: TempoMode;
}

/** A pile size this high means "show them all". */
export const ALL_PER_PILE = 20;

export const DEFAULT_PER_PILE = 8;

/** The pitch the next track needs, also at half or double time, and whether a fader of `range` percent reaches it. */
export function tempoFit(fromBpm: number | undefined, toBpm: number | undefined, range: number): TempoFit {
  const match = compareBpm(fromBpm, toBpm, range);
  if (match === null) return { pitch: null, mode: 'unknown' };
  const pitch = Math.round(match.pitchPercent * 10) / 10 || 0;
  if (!match.compatible) return { pitch, mode: 'out' };
  return { pitch, mode: match.relation === 'same' ? 'in' : match.relation };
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
  /** The pitch fader range in percent, from the header: what it reaches is in tempo. */
  range: number;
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

/** What the tempo counter lets through: the ones in tempo first, then the ones off tempo. */
function pickCards(inTempo: DigCard[], offTempo: DigCard[], filter: TempoFilter): DigCard[] {
  if (filter === 'in') return inTempo;
  if (filter === 'off') return offTempo;
  return inTempo.concat(offTempo);
}

/**
 * Every card of a pile, in the order of the table: what the tempo counter lets through, the ones in
 * tempo first. The table shows the first few of these (the cap of the pile); the panel shows them all.
 */
export function pileCards(pile: Pile, filter: TempoFilter): DigCard[] {
  return pickCards(pile.inTempo, pile.offTempo, filter);
}

function byTempoThenTitle(a: DigCard, b: DigCard): number {
  const da = a.tempo.pitch === null ? 999 : Math.abs(a.tempo.pitch);
  const db = b.tempo.pitch === null ? 999 : Math.abs(b.tempo.pitch);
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
      bucket.push({ track, tempo: tempoFit(current.bpm, track.bpm, options.range) });
    }
  }
  return kinds.map((kind) => {
    const all = (buckets.get(kind.id) as DigCard[]).sort(byTempoThenTitle);
    const inTempo = all.filter((c) => isInTempo(c.tempo));
    const offTempo = all.filter((c) => !isInTempo(c.tempo));
    const picked = pickCards(inTempo, offTempo, options.tempoFilter);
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

/**
 * The pile a key falls in when it is played after another: the jump from `from` to `to` in the
 * terms of the five piles, or null when either has no key or the two do not relate that way.
 */
export function kindBetween(from: KeyCode | undefined, to: KeyCode | undefined): JumpKind | null {
  if (!from || !to) return null;
  const relation = keyRelation(from, to);
  const id = relation ? kindForRelation(relation.type) : null;
  return id === null ? null : jumpKind(id);
}

/**
 * For a reference track, the pile every other track would land in: the colour and label a row of
 * the shared track list carries on every tab. One pass, the same rules as the piles themselves.
 */
export function fitIndex(from: Track | null, tracks: readonly Track[], range: number): Map<string, JumpKind> {
  const index = new Map<string, JumpKind>();
  if (!from?.key) return index;
  const piles = buildPiles(from, tracks, { kinds: ALL_KIND_IDS, range, maxPerPile: ALL_PER_PILE, tempoFilter: 'all' });
  for (const pile of piles) for (const card of pile.all) index.set(card.track.id, pile.kind);
  return index;
}

/**
 * The jump a set transition makes, in the terms of the piles: its kind when the keys relate as one
 * of the five, `null` for the other relations (a diagonal, a parallel key), and `pitched` when the
 * transition only works with a pitch change.
 */
export function transitionKind(match: { key: { type: KeyRelationType } | null; pitchTip: unknown } | null): {
  kind: JumpKind | null;
  pitched: boolean;
} {
  if (!match) return { kind: null, pitched: false };
  if (!match.key) return { kind: null, pitched: match.pitchTip !== null };
  const id = kindForRelation(match.key.type);
  return { kind: id === null ? null : jumpKind(id), pitched: false };
}
