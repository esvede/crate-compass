import { isSameTrack, matchTracks } from './matcher';
import type { MatchOptions } from './matcher';
import { normText } from './normalize';
import type { SetItem, Track } from './types';

export type HealthIssueType =
  | 'missing-track'
  | 'clash-pair'
  | 'clash'
  | 'key-unknown'
  | 'bpm-jump'
  | 'energy-dip'
  | 'repeat-artist'
  | 'duplicate';

export interface HealthIssue {
  type: HealthIssueType;
  /** 0-based positions in the set this concerns, in set order. */
  positions: number[];
  message: string;
}

/** An energy drop of this many points or more in one transition reads as a dip. */
const ENERGY_DIP_THRESHOLD = 3;

function resolveTracks(items: readonly SetItem[], tracksById: ReadonlyMap<string, Track>): (Track | undefined)[] {
  return items.map((item) => tracksById.get(item.trackId));
}

/**
 * What a DJ would want flagged before playing a set: any transition that does not fit, two
 * clashing transitions back to back, a tempo jump beyond the pitch range, a sharp energy drop, the
 * same artist twice running, and any track that is in the set more than once. A track without a key
 * is common in a vinyl library and is never a clash by itself: that transition is reported calmly
 * as "key unknown" instead, and does not count towards two clashes in a row.
 */
export function checkSetHealth(
  items: readonly SetItem[],
  tracksById: ReadonlyMap<string, Track>,
  options: MatchOptions = {},
): HealthIssue[] {
  const tracks = resolveTracks(items, tracksById);
  const issues: HealthIssue[] = [];
  const clashes: boolean[] = [];

  // A set that points at tracks this library does not have is not a clean set: nothing around that
  // gap can be judged, and saying "no issues found" over it would be a lie.
  for (let i = 0; i < tracks.length; i++) {
    if (tracks[i]) continue;
    issues.push({
      type: 'missing-track',
      positions: [i],
      message: `Track ${i + 1} is not in this library: its fit cannot be checked. Remove or replace it.`,
    });
  }

  for (let i = 0; i < tracks.length - 1; i++) {
    const from = tracks[i];
    const to = tracks[i + 1];
    if (!from || !to) {
      clashes.push(false);
      continue;
    }
    if (!from.key || !to.key) {
      clashes.push(false);
      issues.push({ type: 'key-unknown', positions: [i, i + 1], message: `${from.title} to ${to.title}: key unknown.` });
      continue;
    }
    const match = matchTracks(from, to, options);
    clashes.push(match === null);
    if (match === null) {
      issues.push({ type: 'clash', positions: [i, i + 1], message: `${from.title} to ${to.title}: no direct fit, key or tempo clash.` });
    }
    if (match?.bpm && !match.bpm.compatible) {
      issues.push({ type: 'bpm-jump', positions: [i, i + 1], message: `${from.title} to ${to.title}: tempo jump beyond the pitch range.` });
    }
    if (match && match.energyDelta !== null && match.energyDelta <= -ENERGY_DIP_THRESHOLD) {
      issues.push({
        type: 'energy-dip',
        positions: [i, i + 1],
        message: `${from.title} to ${to.title}: energy drops by ${Math.abs(match.energyDelta)}.`,
      });
    }
    if (from.artist !== '' && normText(from.artist) === normText(to.artist)) {
      issues.push({ type: 'repeat-artist', positions: [i, i + 1], message: `${from.artist} plays twice in a row.` });
    }
  }

  for (let i = 0; i < clashes.length - 1; i++) {
    if (clashes[i] && clashes[i + 1]) {
      issues.push({ type: 'clash-pair', positions: [i, i + 1, i + 2], message: 'Two clashing transitions in a row: nothing here fits on either side.' });
    }
  }

  for (let i = 0; i < tracks.length; i++) {
    for (let j = i + 1; j < tracks.length; j++) {
      const a = tracks[i];
      const b = tracks[j];
      if (a && b && isSameTrack(a, b)) {
        issues.push({ type: 'duplicate', positions: [i, j], message: `${a.title} is in the set twice.` });
      }
    }
  }

  return issues.sort((a, b) => (a.positions[0] as number) - (b.positions[0] as number));
}
