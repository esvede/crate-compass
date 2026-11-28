import { findMatches, isAcceptableMatch, isSameTrack, keyRelation, matchTracks } from './matcher';
import type { Match, MatchOptions } from './matcher';
import type { KeyCode, Track } from './types';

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
  lastKey: KeyCode;
}

/** How many partial routes stay in play after each step, and how many branches each one tries. */
const BEAM_WIDTH = 30;
const BRANCH_FACTOR = 6;
/** Per step, only the keys closest to the end key (by the 24-key graph below) are considered, and
 * only this many tracks of each: a library can have thousands of tracks in one key, but trying every
 * one of them at every step is what made this 5+ seconds at 10,000 tracks. */
const KEYS_PER_STEP = 6;
const TRACKS_PER_KEY = 40;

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

function keyId(key: KeyCode): string {
  return `${key.tonic}-${key.mode}`;
}

function allKeys(): KeyCode[] {
  const out: KeyCode[] = [];
  for (const mode of ['minor', 'major'] as const) {
    for (let tonic = 0; tonic < 12; tonic++) out.push({ tonic, mode });
  }
  return out;
}

/**
 * The key-only score for going directly from `a` to `b`, ignoring BPM and energy: this only guides
 * the search towards the end key, the real fit (including BPM) is checked per track afterwards.
 * Deliberately direct-relation only, not a pitch tip: a pitch tip also needs the tempos to already
 * be close (within `TIP_TEMPO_SLACK`), which this per-key graph cannot know, and crediting it anyway
 * made nearly every key look one hop from the end, burying the keys with a real, usable edge.
 */
function directKeyScore(a: KeyCode, b: KeyCode): number {
  return keyRelation(a, b)?.score ?? 0;
}

interface KeyGraph {
  /** Fewest hops from a key to `end`, ignoring track availability. Infinity when unreachable. */
  hopsToEnd: Map<string, number>;
  /** A rough lower bound on the remaining (1 - score) cost from a key to `end`. */
  costToEnd: Map<string, number>;
}

/**
 * Only 24 keys exist, so this coarse graph (ignoring which tracks the library actually has) is
 * cheap to search exhaustively once per call. It drives two things: a hard prune (a key that cannot
 * reach the end key in the hops left is dropped outright, however good its score looks right now),
 * and a soft steer (candidates are ranked by cost-so-far plus this estimate, not by cost-so-far
 * alone). Without it a library with hundreds of tracks in one key floods the beam with same-key
 * "free" steps and never explores toward the end key until it is already too late.
 */
function buildKeyGraph(end: KeyCode): KeyGraph {
  const nodes = allKeys();
  const endId = keyId(end);
  const hopsToEnd = new Map<string, number>([[endId, 0]]);
  const costToEnd = new Map<string, number>([[endId, 0]]);
  for (let iter = 0; iter < nodes.length; iter++) {
    let changed = false;
    for (const a of nodes) {
      const aId = keyId(a);
      for (const b of nodes) {
        const bId = keyId(b);
        const bHops = hopsToEnd.get(bId);
        if (bHops === undefined) continue;
        const score = directKeyScore(a, b);
        if (score <= 0) continue;
        const hops = bHops + 1;
        const cost = (costToEnd.get(bId) as number) + (1 - score);
        if (hops < (hopsToEnd.get(aId) ?? Infinity)) {
          hopsToEnd.set(aId, hops);
          changed = true;
        }
        if (cost < (costToEnd.get(aId) ?? Infinity)) {
          costToEnd.set(aId, cost);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return { hopsToEnd, costToEnd };
}

/**
 * The smoothest way from `start` to `end` in exactly `length` tracks, through the compatibility
 * graph of the library (an edge exists where `matchTracks` finds a fit). A beam search, not an
 * exhaustive one: at 10,000 tracks a true shortest path over every loop-free route of a given
 * length is not tractable, so this keeps the best `BEAM_WIDTH` partial routes after every step
 * instead of all of them, steered by the key graph above towards the end key. Returns the best
 * `alternatives` routes, best (smoothest) first; an empty array means no route of that length
 * connects the two tracks.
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
    return match && isAcceptableMatch(match, options)
      ? [{ steps: buildSteps([start.id, end.id], byId, options), cost: 1 - match.score }]
      : [];
  }

  if (!start.key || !end.key) return [];
  const { hopsToEnd, costToEnd } = buildKeyGraph(end.key);
  const costToEndOf = (key: KeyCode): number => costToEnd.get(keyId(key)) ?? Infinity;
  const nodes = allKeys();

  const tracksByKey = new Map<string, Track[]>();
  for (const t of library) {
    if (!t.key) continue;
    const list = tracksByKey.get(keyId(t.key)) ?? [];
    list.push(t);
    tracksByKey.set(keyId(t.key), list);
  }

  let frontier: PartialPath[] = [{ trackIds: [start.id], cost: 0, lastKey: start.key }];
  const intermediateSteps = length - 2;
  for (let step = 0; step < intermediateSteps && frontier.length > 0; step++) {
    // Hops left after this step, including the final hop into `end`.
    const remainingHops = intermediateSteps - step;
    const next: PartialPath[] = [];
    for (const path of frontier) {
      const lastId = path.trackIds[path.trackIds.length - 1] as string;
      const last = byId.get(lastId);
      if (!last || !last.key) continue;
      const used = new Set(path.trackIds);

      const rankedKeys = nodes
        .filter((k) => (hopsToEnd.get(keyId(k)) ?? Infinity) <= remainingHops)
        .map((k) => ({ key: k, estimate: 1 - directKeyScore(last.key as KeyCode, k) + costToEndOf(k) }))
        .filter((r) => Number.isFinite(r.estimate))
        .sort((a, b) => a.estimate - b.estimate)
        .slice(0, KEYS_PER_STEP);

      const pool: Track[] = [];
      for (const { key } of rankedKeys) {
        let added = 0;
        for (const t of tracksByKey.get(keyId(key)) ?? []) {
          if (used.has(t.id) || isSameTrack(end, t)) continue;
          pool.push(t);
          if (++added >= TRACKS_PER_KEY) break;
        }
      }

      const candidates = findMatches(last, pool, options)
        .map((m) => ({ match: m, estimate: 1 - m.score + (m.track.key ? costToEndOf(m.track.key) : Infinity) }))
        .sort((a, b) => a.estimate - b.estimate)
        .slice(0, BRANCH_FACTOR);
      for (const { match: m } of candidates) {
        next.push({ trackIds: [...path.trackIds, m.track.id], cost: path.cost + (1 - m.score), lastKey: m.track.key as KeyCode });
      }
    }
    next.sort((a, b) => a.cost + costToEndOf(a.lastKey) - (b.cost + costToEndOf(b.lastKey)));
    frontier = next.slice(0, BEAM_WIDTH);
  }

  const completed: Route[] = [];
  for (const path of frontier) {
    const lastId = path.trackIds[path.trackIds.length - 1] as string;
    const last = byId.get(lastId);
    if (!last) continue;
    const match = matchTracks(last, end, options);
    if (!match || !isAcceptableMatch(match, options)) continue;
    completed.push({ steps: buildSteps([...path.trackIds, end.id], byId, options), cost: path.cost + (1 - match.score) });
  }
  completed.sort((a, b) => a.cost - b.cost);
  return completed.slice(0, alternatives);
}
