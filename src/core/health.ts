import { isSameTrack, matchTracks } from './matcher';
import type { MatchOptions } from './matcher';
import { normText } from './normalize';
import type { SetItem, Track } from './types';

export type HealthIssueType = 'clash-pair' | 'bpm-jump' | 'energy-dip' | 'repeat-artist' | 'duplicate';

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
 * What a DJ would want flagged before playing a set: two clashing transitions back to back, a
 * tempo jump beyond the pitch range, a sharp energy drop, the same artist twice running, and any
 * track that is in the set more than once.
 */
export function checkSetHealth(
  items: readonly SetItem[],
  tracksById: ReadonlyMap<string, Track>,
  options: MatchOptions = {},
): HealthIssue[] {
  const tracks = resolveTracks(items, tracksById);
  const issues: HealthIssue[] = [];
  const clashes: boolean[] = [];

  for (let i = 0; i < tracks.length - 1; i++) {
    const from = tracks[i];
    const to = tracks[i + 1];
    if (!from || !to) {
      clashes.push(false);
      continue;
    }
    const match = matchTracks(from, to, options);
    clashes.push(match === null);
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
