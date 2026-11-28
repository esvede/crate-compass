import { formatKey, sameKey, transpose, wheelNumber } from './keys';
import type { KeyNotation } from './keys';
import { normText } from './normalize';
import { compareBpm, DEFAULT_PITCH_RANGE, formatPitch, pitchForSemitones, tempoFitsRange } from './pitch';
import type { BpmMatch } from './pitch';
import type { KeyCode, Track } from './types';

/**
 * Normalising an artist and a title is not free (an NFD fold and two passes), and the route search
 * asks the same question about the same tracks tens of thousands of times. Tracks are replaced, not
 * mutated, when a DJ edits one, so the answer per object is stable; a WeakMap keeps the cache to
 * the tracks that are still in use.
 */
const normalisedNames = new WeakMap<Track, { artist: string; title: string }>();

function normalisedName(track: Track): { artist: string; title: string } {
  let cached = normalisedNames.get(track);
  if (!cached) {
    cached = { artist: normText(track.artist), title: normText(track.title) };
    normalisedNames.set(track, cached);
  }
  return cached;
}

/** Same track under a different id: same file path, or same normalised artist and title. */
export function isSameTrack(a: Track, b: Track): boolean {
  if (a.id === b.id) return true;
  if (a.source.path && b.source.path) return a.source.path === b.source.path;
  const left = normalisedName(a);
  const right = normalisedName(b);
  return left.artist === right.artist && left.title === right.title;
}

export type KeyRelationType =
  | 'same'
  | 'relative'
  | 'step-up'
  | 'step-down'
  | 'diagonal'
  | 'energy-boost'
  | 'parallel'
  | 'semitone-up';

export interface KeyRelation {
  type: KeyRelationType;
  /** 0..1: how safe the blend is. */
  score: number;
  reason: string;
}

/** Scores follow the priorities of the first version's rule set. */
const KEY_SCORES: Record<KeyRelationType, number> = {
  same: 1,
  relative: 0.9,
  'step-up': 0.9,
  'step-down': 0.9,
  diagonal: 0.7,
  'energy-boost': 0.6,
  parallel: 0.55,
  'semitone-up': 0.5,
};

/** A relation at or above this score is a "safe" mix. */
export const SAFE_SCORE = 0.9;

function relationType(from: KeyCode, to: KeyCode): KeyRelationType | null {
  const steps = (wheelNumber(to) - wheelNumber(from) + 12) % 12;
  if (from.mode === to.mode) {
    if (steps === 0) return 'same';
    if (steps === 1) return 'step-up';
    if (steps === 11) return 'step-down';
    if (steps === 2) return 'energy-boost';
    if (steps === 7) return 'semitone-up';
    return null;
  }
  if (steps === 0) return 'relative';
  if (from.tonic === to.tonic) return 'parallel';
  if (steps === 1) return 'diagonal';
  return null;
}

function relationReason(type: KeyRelationType, to: KeyCode): string {
  switch (type) {
    case 'same':
      return 'same key';
    case 'relative':
      return `relative ${to.mode}`;
    case 'step-up':
      return 'one step up on the wheel';
    case 'step-down':
      return 'one step down on the wheel';
    case 'diagonal':
      return `one step up, to ${to.mode}`;
    case 'energy-boost':
      return 'energy boost: up 2 semitones';
    case 'parallel':
      return `parallel ${to.mode}`;
    case 'semitone-up':
      return 'up 1 semitone';
  }
}

/** How the key of the next track relates to the current one. Null: no harmonic relation. */
export function keyRelation(from: KeyCode, to: KeyCode): KeyRelation | null {
  const type = relationType(from, to);
  return type === null ? null : { type, score: KEY_SCORES[type], reason: relationReason(type, to) };
}

/** All keys that mix out of this one, best first. */
export function compatibleKeys(from: KeyCode): { key: KeyCode; relation: KeyRelation }[] {
  const out: { key: KeyCode; relation: KeyRelation }[] = [];
  for (const mode of ['minor', 'major'] as const) {
    for (let tonic = 0; tonic < 12; tonic++) {
      const key: KeyCode = { tonic, mode };
      const relation = keyRelation(from, key);
      if (relation) out.push({ key, relation });
    }
  }
  return out.sort((a, b) => b.relation.score - a.relation.score);
}

export interface MatchOptions {
  /** Pitch fader range in percent: 6, 10, 16 or 100 (wide). Also the BPM tolerance. */
  pitchRange?: number;
  /** Notation used in reasons that name a key. */
  notation?: KeyNotation;
  /** Also return tracks whose tempo is out of reach. */
  includeBpmMismatch?: boolean;
}

/** Tempo difference in percent that may remain after a pitch tip: about a quarter semitone. */
const TIP_TEMPO_SLACK = 1.5;

export interface PitchTip {
  /** Pitch change on the next track, without key lock. */
  pitchPercent: number;
  landsIn: KeyCode;
  relation: KeyRelation;
  text: string;
}

/**
 * For a track that does not fit as it is: look for a pitch change without key lock that moves it by a
 * whole number of semitones into a compatible key, while the tempo stays within reach.
 */
export function pitchTip(
  from: Pick<Track, 'key' | 'bpm'>,
  to: Pick<Track, 'key' | 'bpm'>,
  options: MatchOptions = {},
): PitchTip | null {
  if (!from.key || !to.key) return null;
  const range = options.pitchRange ?? DEFAULT_PITCH_RANGE;
  let best: PitchTip | null = null;
  for (const semitones of [-1, 1, -2, 2, -3, 3]) {
    const pitchPercent = pitchForSemitones(semitones);
    if (Math.abs(pitchPercent) > range) continue;
    const landsIn = transpose(to.key, semitones);
    const relation = keyRelation(from.key, landsIn);
    if (!relation) continue;
    if (from.bpm && to.bpm) {
      // The same tempo rule the router uses: the pitch the DJ really has to set to run these two
      // together is the one that lines the tempos up, and that one has to fit on the fader. Without
      // this a tip was offered at "key jump plus slack" (7.14% on a fader of 6), which no DJ can set.
      if (!options.includeBpmMismatch && !tempoFitsRange(from.bpm, to.bpm, range)) continue;
      // And that pitch has to land close enough to the whole semitone, or the key is detuned again.
      const after = compareBpm(from.bpm, to.bpm * (1 + pitchPercent / 100), range);
      if (!after || Math.abs(after.pitchPercent) > TIP_TEMPO_SLACK) continue;
    }
    if (best === null || relation.score > best.relation.score) {
      const name = formatKey(landsIn, options.notation);
      best = {
        pitchPercent,
        landsIn,
        relation,
        text: `with ${formatPitch(pitchPercent)} pitch this lands in ${name}: ${relation.reason}`,
      };
    }
  }
  return best;
}

export interface Match {
  track: Track;
  /** 0..1, higher is better. */
  score: number;
  /** Direct key relation, or null when the track only fits through the pitch tip. */
  key: KeyRelation | null;
  bpm: BpmMatch | null;
  /** Energy of the next track minus the current one. */
  energyDelta: number | null;
  pitchTip: PitchTip | null;
  /** Why this track is suggested, most important first. */
  reasons: string[];
}

function bpmReason(bpm: BpmMatch): string {
  const pitch = Math.abs(bpm.pitchPercent) < 0.05 ? 'same tempo' : `${formatPitch(bpm.pitchPercent)} pitch`;
  if (bpm.relation === 'double') return `double time, ${pitch}`;
  if (bpm.relation === 'half') return `half time, ${pitch}`;
  return pitch;
}

function energyReason(delta: number): string {
  if (delta === 0) return 'same energy';
  return `energy ${delta > 0 ? '+' : '-'}${Math.abs(delta)}`;
}

/** Rate one transition. Null when the keys do not fit, not even with a pitch change. */
export function matchTracks(from: Track, to: Track, options: MatchOptions = {}): Match | null {
  if (!from.key || !to.key) return null;
  const range = options.pitchRange ?? DEFAULT_PITCH_RANGE;
  const key = keyRelation(from.key, to.key);
  const bpm = compareBpm(from.bpm, to.bpm, range);
  const tip = key ? null : pitchTip(from, to, options);
  if (!key && !tip) return null;

  const energyDelta = from.energy !== undefined && to.energy !== undefined ? to.energy - from.energy : null;
  const reasons: string[] = [];
  let keyScore: number;
  let bpmScore: number;
  if (key) {
    keyScore = key.score;
    reasons.push(sameKey(from.key, to.key) ? key.reason : `${key.reason} (${formatKey(to.key, options.notation)})`);
    bpmScore = bpm ? Math.max(0, 1 - Math.abs(bpm.pitchPercent) / range) : 0.5;
    if (bpm) reasons.push(bpmReason(bpm));
  } else {
    const t = tip as PitchTip;
    // A pitched fit is never as clean as a direct one.
    keyScore = t.relation.score * 0.8;
    bpmScore = 0.5;
    reasons.push(t.text);
  }
  if (energyDelta !== null) reasons.push(energyReason(energyDelta));
  const energyScore = energyDelta === null ? 0.5 : 1 - Math.min(Math.abs(energyDelta), 4) / 4;

  return {
    track: to,
    score: Math.round((keyScore * 0.6 + bpmScore * 0.3 + energyScore * 0.1) * 1000) / 1000,
    key,
    bpm,
    energyDelta,
    pitchTip: tip,
    reasons,
  };
}

/**
 * Whether a match is good enough to offer: a direct key fit still needs the tempo within reach,
 * unless the caller explicitly wants mismatched tempos included.
 */
export function isAcceptableMatch(match: Match, options: MatchOptions = {}): boolean {
  if (options.includeBpmMismatch) return true;
  return !(match.key && match.bpm && !match.bpm.compatible);
}

/**
 * Ranked suggestions for what to play after `from`. Other copies of the same track (same path, or
 * same normalised artist and title) are never suggested: they would just repeat the track just played.
 */
export function findMatches(from: Track, tracks: readonly Track[], options: MatchOptions = {}): Match[] {
  const out: Match[] = [];
  for (const track of tracks) {
    if (isSameTrack(from, track)) continue;
    const match = matchTracks(from, track, options);
    if (!match) continue;
    if (!isAcceptableMatch(match, options)) continue;
    out.push(match);
  }
  return out.sort((a, b) => b.score - a.score || a.track.title.localeCompare(b.track.title));
}
