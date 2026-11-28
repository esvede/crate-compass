import { transpose } from './keys';
import { findMatches, isAcceptableMatch, isSameTrack, keyRelation, matchTracks } from './matcher';
import type { Match, MatchOptions } from './matcher';
import { compareBpm, DEFAULT_PITCH_RANGE, pitchForSemitones } from './pitch';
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
  /** The most recent known tempo on this path: a track without a BPM does not reset it. */
  bpm: number | undefined;
}

/** How many partial routes stay in play after each step, and how many branches each one tries. */
const BEAM_WIDTH = 30;
const BRANCH_FACTOR = 6;
/** Branches per path at the join step. Every one of them completes a route, so a handful is plenty. */
const JOIN_BRANCH = 6;
/**
 * The step before the join is the decisive one: whatever it keeps is all the search can still join
 * onto the end track, and joining is cheap (one matchTracks per pair). So the beam widens there.
 * On a big library that product has to stay bounded, hence two widths.
 */
const SMALL_LIBRARY = 2000;
const JOIN_BEAM_SMALL = 200;
const JOIN_BEAM_LARGE = 60;
/** Per step, keys are tried closest-to-the-end first, and only this many tracks of each key, with a
 * hard cap on the pool: a library can have thousands of tracks in one key, and trying every one of
 * them at every step is what made this 5+ seconds at 10,000 tracks. */
const TRACKS_PER_KEY = 40;
/** At the join step every key that can still reach the end matters more than depth within one key:
 * tracks in one key differ only by tempo and energy, and the tempo is already filtered. */
const TRACKS_PER_KEY_JOIN = 8;
const POOL_LIMIT = 400;
/** Weight of the tempo term in the ranking (the hard tempo prune does the real work). */
const TEMPO_WEIGHT = 0.6;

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
 * How far apart two tempos are in percent, taking half and double time into account. 0 when either
 * tempo is unknown: an unknown tempo is no evidence either way.
 */
function tempoGap(from: number | undefined, to: number | undefined, range: number): number {
  const match = compareBpm(from, to, range);
  return match ? Math.abs(match.pitchPercent) : 0;
}

/**
 * Whether a tempo can still be bridged within `hops` transitions of `range` percent each. With both
 * tempos known this is a sound bound, so it prunes without losing routes; with one unknown it says
 * yes, and the last known tempo carried along the path keeps the chain honest (see `PartialPath.bpm`).
 */
function tempoReachable(from: number | undefined, to: number | undefined, range: number, hops = 1): boolean {
  if (from === undefined || to === undefined) return true;
  return tempoGap(from, to, range) <= range * hops + 1e-9;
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

/**
 * Whether `matchTracks` could join these two keys through a pitch tip at this pitch range. The hard
 * prune has to know about these edges: pruning on direct relations only threw away intermediates
 * the matcher itself accepts, and reported no route where one existed.
 */
function tipKeyEdge(a: KeyCode, b: KeyCode, range: number): boolean {
  for (const semitones of [-1, 1, -2, 2, -3, 3]) {
    if (Math.abs(pitchForSemitones(semitones)) > range) continue;
    if (keyRelation(a, transpose(b, semitones))) return true;
  }
  return false;
}

interface KeyGraph {
  /** Fewest hops from a key to `end` over every edge the matcher allows. Infinity when unreachable. */
  hopsToEnd: Map<string, number>;
  /** A rough lower bound on the remaining (1 - score) cost from a key to `end`, over direct relations. */
  costToEnd: Map<string, number>;
}

/**
 * Only 24 keys exist, so this coarse graph (ignoring which tracks the library actually has) is
 * cheap to search exhaustively once per call. It drives two things: a hard prune (a key that cannot
 * reach the end key in the hops left is dropped outright, however good its score looks right now),
 * and a soft steer (candidates are ranked by cost-so-far plus this estimate, not by cost-so-far
 * alone). Without it a library with hundreds of tracks in one key floods the beam with same-key
 * free steps and never explores toward the end key until it is already too late. The prune uses
 * every edge the matcher uses (pitch tips included), the steer only the direct relations.
 */
function buildKeyGraph(end: KeyCode, range: number): KeyGraph {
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
        if (score > 0) {
          const cost = (costToEnd.get(bId) as number) + (1 - score);
          if (cost < (costToEnd.get(aId) ?? Infinity)) {
            costToEnd.set(aId, cost);
            changed = true;
          }
        }
        if (score <= 0 && !tipKeyEdge(a, b, range)) continue;
        const hops = bHops + 1;
        if (hops < (hopsToEnd.get(aId) ?? Infinity)) {
          hopsToEnd.set(aId, hops);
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
 * length is not tractable. It runs forwards from `start`, steered towards the end key and the end
 * tempo, and the last intermediate track is always picked from the tracks that already fit into
 * `end`, so a route is never dropped on its final hop. Returns the best `alternatives` routes, best
 * (smoothest) first; an empty array means the search found no route of that length.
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
  const range = options.pitchRange ?? DEFAULT_PITCH_RANGE;

  if (length === 2) {
    const match = matchTracks(start, end, options);
    return match && isAcceptableMatch(match, options)
      ? [{ steps: buildSteps([start.id, end.id], byId, options), cost: 1 - match.score }]
      : [];
  }

  if (!start.key || !end.key) return [];
  const { hopsToEnd, costToEnd } = buildKeyGraph(end.key, range);
  const costToEndOf = (key: KeyCode): number => costToEnd.get(keyId(key)) ?? Infinity;
  const nodes = allKeys();

  const usable = library.filter((t) => t.key && !isSameTrack(t, start) && !isSameTrack(t, end));

  // Every track that already fits into the end track. The last intermediate is always one of these,
  // so a route is never built up only to die on its final hop.
  const endIds = new Set<string>();
  for (const track of usable) {
    const match = matchTracks(track, end, options);
    if (match && isAcceptableMatch(match, options)) endIds.add(track.id);
  }
  if (endIds.size === 0) return [];

  const tracksByKey = new Map<string, Track[]>();
  for (const t of usable) {
    const id = keyId(t.key as KeyCode);
    const list = tracksByKey.get(id) ?? [];
    list.push(t);
    tracksByKey.set(id, list);
  }

  const joinBeam = usable.length <= SMALL_LIBRARY ? JOIN_BEAM_SMALL : JOIN_BEAM_LARGE;
  /** How badly a tempo still misses the end tempo, with the hops left to fix it. */
  const tempoTerm = (bpm: number | undefined, hops: number): number => {
    const gap = tempoGap(bpm, end.bpm, range);
    if (gap === 0) return 0;
    return TEMPO_WEIGHT * Math.min(1, gap / (range * Math.max(1, hops)));
  };

  let frontier: PartialPath[] = [{ trackIds: [start.id], cost: 0, lastKey: start.key, bpm: start.bpm }];
  const intermediateSteps = length - 2;
  for (let step = 0; step < intermediateSteps && frontier.length > 0; step++) {
    // Hops left from a track placed at this step to `end`, including the final hop into `end`.
    const remainingHops = intermediateSteps - step;
    const isJoinStep = remainingHops === 1;
    const beamWidth = remainingHops === 2 ? joinBeam : BEAM_WIDTH;
    const branch = isJoinStep ? JOIN_BRANCH : Math.max(BRANCH_FACTOR, Math.ceil(beamWidth / frontier.length));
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
        .sort((a, b) => a.estimate - b.estimate);

      const pool: Track[] = [];
      for (const { key } of rankedKeys) {
        if (pool.length >= POOL_LIMIT) break;
        let added = 0;
        for (const t of tracksByKey.get(keyId(key)) ?? []) {
          if (used.has(t.id)) continue;
          // On the last intermediate step, only tracks that already fit into the end track.
          if (isJoinStep && !endIds.has(t.id)) continue;
          // One hop from here, and still able to reach the end tempo in the hops that are left.
          if (!tempoReachable(path.bpm, t.bpm, range)) continue;
          // A track without a BPM of its own carries the tempo of the path, it does not erase it.
          if (!tempoReachable(t.bpm ?? path.bpm, end.bpm, range, remainingHops)) continue;
          pool.push(t);
          if (++added >= (isJoinStep ? TRACKS_PER_KEY_JOIN : TRACKS_PER_KEY) || pool.length >= POOL_LIMIT) break;
        }
      }

      const candidates = findMatches(last, pool, options)
        .filter((m) => tempoReachable(path.bpm, m.track.bpm, range))
        .map((m) => ({
          match: m,
          estimate:
            1 - m.score + (m.track.key ? costToEndOf(m.track.key) : Infinity) + tempoTerm(m.track.bpm ?? path.bpm, remainingHops),
        }))
        .sort((a, b) => a.estimate - b.estimate)
        .slice(0, branch);
      for (const { match: m } of candidates) {
        next.push({
          trackIds: [...path.trackIds, m.track.id],
          cost: path.cost + (1 - m.score),
          lastKey: m.track.key as KeyCode,
          bpm: m.track.bpm ?? path.bpm,
        });
      }
    }
    const rank = (p: PartialPath): number => p.cost + costToEndOf(p.lastKey) + tempoTerm(p.bpm, remainingHops - 1);
    next.sort((a, b) => rank(a) - rank(b));
    frontier = next.slice(0, beamWidth);
  }

  const completed: Route[] = [];
  for (const path of frontier) {
    const lastId = path.trackIds[path.trackIds.length - 1] as string;
    const last = byId.get(lastId);
    if (!last) continue;
    // A track without a BPM is not a tempo joker: the last known tempo still has to reach the end.
    if (!tempoReachable(path.bpm, end.bpm, range)) continue;
    const match = matchTracks(last, end, options);
    if (!match || !isAcceptableMatch(match, options)) continue;
    completed.push({ steps: buildSteps([...path.trackIds, end.id], byId, options), cost: path.cost + (1 - match.score) });
  }
  completed.sort((a, b) => a.cost - b.cost);
  return completed.slice(0, alternatives);
}
