import { findMatches, isSameTrack, matchTracks } from './matcher';
import type { Match, MatchOptions } from './matcher';
import type { Track } from './types';

export interface RouteStep {
  track: Track;
  /** Transition from the previous step; null for the first step (the start track itself). */
  transition: Match | null;
}

export interface Route {
  steps: RouteStep[];
  /** Sum of (1 - score) over every transition: lower is smoother, 0 is a perfect bridge. */
  cost: number;
}

interface PartialPath {
  trackIds: string[];
  cost: number;
}

/** How many partial routes stay in play after each step, and how many branches each one tries. */
const BEAM_WIDTH = 30;
const BRANCH_FACTOR = 6;

function buildSteps(trackIds: readonly string[], byId: ReadonlyMap<string, Track>, options: MatchOptions): RouteStep[] {
  const steps: RouteStep[] = [];
  let prev: Track | null = null;
  for (const id of trackIds) {
    const track = byId.get(id) as Track;
    steps.push({ track, transition: prev ? matchTracks(prev, track, options) : null });
    prev = track;
  }
  return steps;
}

/**
 * The smoothest way from `start` to `end` in exactly `length` tracks, through the compatibility
 * graph of the library (an edge exists where `matchTracks` finds a fit). A beam search, not an
 * exhaustive one: at 10,000 tracks a true shortest path over every loop-free route of a given
 * length is not tractable, so this keeps the best `BEAM_WIDTH` partial routes after every step
 * instead of all of them. Returns the best `alternatives` routes, best (smoothest) first; an empty
 * array means no route of that length connects the two tracks.
 */
export function findRoutes(
  start: Track,
  end: Track,
  length: number,
  library: readonly Track[],
  options: MatchOptions = {},
  alternatives = 3,
): Route[] {
  if (length < 2 || isSameTrack(start, end)) return [];
  const byId = new Map(library.map((t) => [t.id, t]));

  if (length === 2) {
    const match = matchTracks(start, end, options);
    return match ? [{ steps: buildSteps([start.id, end.id], byId, options), cost: 1 - match.score }] : [];
  }

  let frontier: PartialPath[] = [{ trackIds: [start.id], cost: 0 }];
  const intermediateSteps = length - 2;
  for (let step = 0; step < intermediateSteps && frontier.length > 0; step++) {
    const next: PartialPath[] = [];
    for (const path of frontier) {
      const lastId = path.trackIds[path.trackIds.length - 1] as string;
      const last = byId.get(lastId);
      if (!last) continue;
      const used = new Set(path.trackIds);
      const pool = library.filter((t) => !used.has(t.id) && !isSameTrack(end, t));
      const candidates = findMatches(last, pool, options).slice(0, BRANCH_FACTOR);
      for (const m of candidates) next.push({ trackIds: [...path.trackIds, m.track.id], cost: path.cost + (1 - m.score) });
    }
    next.sort((a, b) => a.cost - b.cost);
    frontier = next.slice(0, BEAM_WIDTH);
  }

  const completed: Route[] = [];
  for (const path of frontier) {
    const lastId = path.trackIds[path.trackIds.length - 1] as string;
    const last = byId.get(lastId);
    if (!last) continue;
    const match = matchTracks(last, end, options);
    if (!match) continue;
    completed.push({ steps: buildSteps([...path.trackIds, end.id], byId, options), cost: path.cost + (1 - match.score) });
  }
  completed.sort((a, b) => a.cost - b.cost);
  return completed.slice(0, alternatives);
}
