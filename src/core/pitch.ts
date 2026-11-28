import { transpose } from './keys';
import type { KeyCode } from './types';

/** Pitch fader ranges as found on club players. 100 is "wide". */
export const PITCH_RANGES = [6, 8, 10, 16, 100] as const;
export type PitchRange = (typeof PITCH_RANGES)[number];
export const DEFAULT_PITCH_RANGE: PitchRange = 10;

export function pitchRangeLabel(range: PitchRange): string {
  return range === 100 ? 'Wide' : `\u00b1${range}%`;
}

/** Semitones a track moves at a pitch change without key lock. About 6% per semitone. */
export function semitonesAtPitch(pitchPercent: number): number {
  return 12 * Math.log2(1 + pitchPercent / 100);
}

/** Pitch change in percent that moves a track by this many semitones. */
export function pitchForSemitones(semitones: number): number {
  return (2 ** (semitones / 12) - 1) * 100;
}

/**
 * More than a quarter tone off the nearest key: calling that "this lands in 8A" would be a lie, so
 * the app names both keys it sits between instead.
 */
export const BETWEEN_KEYS_CENTS = 25;

export interface KeyAtPitch {
  /** Nearest key the track lands in. */
  key: KeyCode;
  /** Exact shift in semitones. */
  semitones: number;
  /** How far the result sits from the nearest key, in cents (-50..50). */
  centsOff: number;
}

/** The key a track lands in at a pitch change without key lock. */
export function keyAtPitch(key: KeyCode, pitchPercent: number): KeyAtPitch {
  const semitones = semitonesAtPitch(pitchPercent);
  const whole = Math.round(semitones);
  return { key: transpose(key, whole), semitones, centsOff: (semitones - whole) * 100 };
}

export type BpmRelation = 'same' | 'half' | 'double';

export interface BpmMatch {
  /** 'double': the next track runs at twice the tempo; 'half': at half the tempo. */
  relation: BpmRelation;
  /** Pitch change on the next track that lines the tempos up. */
  pitchPercent: number;
  /** True when that pitch change is within the pitch range. */
  compatible: boolean;
}

/** Compare tempos, also at half and double time. Returns null when a BPM is missing. */
export function compareBpm(fromBpm: number | undefined, toBpm: number | undefined, range: number = DEFAULT_PITCH_RANGE): BpmMatch | null {
  if (!fromBpm || !toBpm || fromBpm <= 0 || toBpm <= 0) return null;
  const options: [BpmRelation, number][] = [
    ['same', fromBpm],
    ['double', fromBpm * 2],
    ['half', fromBpm / 2],
  ];
  let best: BpmMatch | null = null;
  for (const [relation, target] of options) {
    const pitchPercent = (target / toBpm - 1) * 100;
    if (best === null || Math.abs(pitchPercent) < Math.abs(best.pitchPercent)) {
      best = { relation, pitchPercent, compatible: Math.abs(pitchPercent) <= range + 1e-9 };
    }
  }
  return best;
}

/**
 * The one tempo rule for a single step: the pitch the DJ has to set on the next track to run it
 * with the current one has to fit inside the fader range they picked. A missing tempo on either
 * side is no evidence either way, so it passes. The matcher and the router both ask this one
 * question, so every step the matcher offers is a step the router may use, and the other way around.
 */
export function tempoFitsRange(fromBpm: number | undefined, toBpm: number | undefined, range: number = DEFAULT_PITCH_RANGE): boolean {
  const match = compareBpm(fromBpm, toBpm, range);
  return match === null || match.compatible;
}

export function formatPitch(pitchPercent: number): string {
  const rounded = Math.round(pitchPercent * 10) / 10;
  if (rounded === 0) return '0%';
  return `${rounded > 0 ? '+' : '-'}${Math.abs(rounded).toFixed(1).replace(/\.0$/, '')}%`;
}
