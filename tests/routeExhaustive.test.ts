/* eslint-disable no-console -- the measured numbers are the point of this file: a fix round is
   judged on them, so they are printed, not hidden behind a passing assertion. */
import { describe, expect, it } from 'vitest';
import { isAcceptableMatch, isSameTrack, matchTracks } from '../src/core/matcher';
import { tempoFitsRange } from '../src/core/pitch';
import { PITCH_RANGES } from '../src/core/pitch';
import { findRoutes } from '../src/core/route';
import type { Track } from '../src/core/types';
import { generateDemoLibrary } from '../src/demo/generate';

/**
 * The bridge tool is a beam search, so it can in principle miss a route that exists. This measures
 * exactly that, against a full search over the demo library a DJ actually sees when they press
 * "Try the demo library": every pair below is one the user could ask for, on every pitch range the
 * app offers.
 *
 * A false "no route" is the failure that matters: the app says it found nothing while a usable
 * route is sitting in the library. The other direction (the beam returning a route) is checked by
 * re-walking every step of every route it returns.
 *
 * Two references, because the router allows a track without a BPM to carry the tempo of the chain:
 *  - strict: a track without a BPM is never an intermediate, so no tempo carrying rule is needed
 *    at all and the reference is beyond argument.
 *  - carry: the rule the router itself uses, re-implemented here from the matcher upwards.
 * Both must be answered: a route either reference finds is a route the user should have been given.
 */

interface Reference {
  exists: (a: Track, b: Track, length: number, mode: Mode) => boolean;
}

type Mode = 'strict' | 'carry';

function buildReference(tracks: readonly Track[], range: number): Reference {
  const options = { pitchRange: range };
  const edgeCache = new Map<string, boolean>();
  const edge = (a: Track, b: Track): boolean => {
    const key = `${a.id}>${b.id}`;
    let value = edgeCache.get(key);
    if (value === undefined) {
      const match = matchTracks(a, b, options);
      value = match !== null && isAcceptableMatch(match, options) && !isSameTrack(a, b);
      edgeCache.set(key, value);
    }
    return value;
  };
  const outCache = new Map<string, Track[]>();
  const outOf = (a: Track): Track[] => {
    let list = outCache.get(a.id);
    if (!list) {
      list = tracks.filter((t) => edge(a, t));
      outCache.set(a.id, list);
    }
    return list;
  };

  /**
   * Backward layers first: which tracks can still reach `b` in k hops, ignoring which tracks are
   * already used. That is a superset, so it prunes the depth first search without losing routes,
   * and it is what makes a full search over 300 tracks finish in reasonable time.
   */
  const exists = (a: Track, b: Track, length: number, mode: Mode): boolean => {
    const mids = tracks.filter(
      (t) => (mode === 'strict' ? t.bpm !== undefined : true) && !isSameTrack(t, a) && !isSameTrack(t, b),
    );
    const midIds = new Set(mids.map((t) => t.id));
    const layers: Set<string>[] = [new Set(), new Set(mids.filter((t) => edge(t, b)).map((t) => t.id))];
    for (let k = 2; k <= length - 2; k++) {
      const previous = layers[k - 1] as Set<string>;
      layers[k] = new Set(mids.filter((t) => outOf(t).some((u) => previous.has(u.id))).map((t) => t.id));
    }
    const walk = (current: Track, bpm: number | undefined, hopsLeft: number, used: Track[]): boolean => {
      if (hopsLeft === 1) return edge(current, b) && (mode === 'strict' || tempoFitsRange(bpm, b.bpm, range));
      for (const next of outOf(current)) {
        if (!midIds.has(next.id) || !(layers[hopsLeft - 1] as Set<string>).has(next.id)) continue;
        if (used.some((u) => isSameTrack(u, next))) continue;
        if (mode === 'carry' && !tempoFitsRange(bpm, next.bpm, range)) continue;
        used.push(next);
        if (walk(next, mode === 'carry' ? (next.bpm ?? bpm) : next.bpm, hopsLeft - 1, used)) return true;
        used.pop();
      }
      return false;
    };
    return walk(a, a.bpm, length - 1, [a]);
  };

  return { exists };
}

interface Counts {
  pairs: number;
  exists: number;
  falseNo: number;
  wrongRoute: number;
  maxMs: number;
}

/** A deterministic pseudo random sequence, so the measured pairs are the same on every run. */
function seeded(seed: number): () => number {
  let r = seed;
  return () => {
    r = (r * 1103515245 + 12345) % 2147483648;
    return r / 2147483648;
  };
}

function measure(tracks: Track[], range: number, length: number, pairCount: number, modes: Mode[], seed = 7): Counts {
  const reference = buildReference(tracks, range);
  const options = { pitchRange: range };
  const edge = (from: Track, to: Track): boolean => {
    const match = matchTracks(from, to, options);
    return match !== null && isAcceptableMatch(match, options);
  };

  const random = seeded(seed);
  const counts: Counts = { pairs: 0, exists: 0, falseNo: 0, wrongRoute: 0, maxMs: 0 };
  for (let i = 0; i < pairCount; i++) {
    const a = tracks[Math.floor(random() * tracks.length)] as Track;
    const b = tracks[Math.floor(random() * tracks.length)] as Track;
    if (isSameTrack(a, b)) continue;
    counts.pairs++;
    const begin = performance.now();
    const routes = findRoutes(a, b, length, tracks, options);
    counts.maxMs = Math.max(counts.maxMs, performance.now() - begin);
    const found = routes.length > 0;
    if (modes.some((mode) => reference.exists(a, b, length, mode))) {
      counts.exists++;
      if (!found) counts.falseNo++;
    }
    for (const route of routes) {
      const steps = route.steps.map((s) => s.track);
      let bpm = a.bpm;
      let walkable = steps.length === length && (steps[0] as Track).id === a.id && (steps[steps.length - 1] as Track).id === b.id;
      walkable &&= new Set(steps.map((s) => s.id)).size === steps.length;
      for (let s = 1; s < steps.length && walkable; s++) {
        const from = steps[s - 1] as Track;
        const to = steps[s] as Track;
        walkable = edge(from, to) && tempoFitsRange(bpm, to.bpm, range);
        bpm = to.bpm ?? bpm;
      }
      if (!walkable) counts.wrongRoute++;
    }
  }
  return counts;
}

describe('the bridge against a full search of the demo library', () => {
  const tracks = generateDemoLibrary(300).tracks.filter((t) => t.key);
  const cases: [number, number][] = [];
  for (const range of PITCH_RANGES) for (const length of [3, 4]) cases.push([range, length]);

  it.each(cases)('never says no route where one exists, at pitch range %i and length %i', (range, length) => {
    const counts = measure(tracks, range, length, 400, ['strict', 'carry']);
    // Logged on purpose: this is the number the fix rounds are measured by.
    console.log(
      `demo 300, range ${range}, length ${length}: ${counts.pairs} pairs, ${counts.exists} with a route, ${counts.falseNo} false "no route", ${counts.wrongRoute} unwalkable routes, slowest search ${Math.round(counts.maxMs)} ms`,
    );
    expect(counts.pairs).toBeGreaterThan(300);
    expect(counts.exists).toBeGreaterThan(50);
    expect(counts.falseNo).toBe(0);
    expect(counts.wrongRoute).toBe(0);
  }, 300_000);
});

describe('long bridges, where the beam does lose routes', () => {
  const tracks = generateDemoLibrary(300).tracks.filter((t) => t.key);

  /**
   * At six tracks the beam starts missing routes a full search finds. That is the honest limit of
   * a beam search and it is why the app says "no route found with this length" and not "none
   * exists". The numbers are pinned so the limit cannot quietly get worse.
   */
  it.each([
    [5, 0],
    [6, 10],
  ])('misses at most %i false "no route" at length %i', (length, allowed) => {
    const counts = measure(tracks, 10, length, 150, ['strict'], 11);
    console.log(
      `demo 300, range 10, length ${length}: ${counts.pairs} pairs, ${counts.exists} with a route, ${counts.falseNo} false "no route", ${counts.wrongRoute} unwalkable routes, slowest search ${Math.round(counts.maxMs)} ms`,
    );
    expect(counts.wrongRoute).toBe(0);
    expect(counts.falseNo).toBeLessThanOrEqual(allowed);
  }, 600_000);
});

describe('the bridge at 10,000 tracks', () => {
  const tracks = generateDemoLibrary(10000).tracks.filter((t) => t.key);

  it('never says no route where one exists at length 3, and stays under 300 ms', () => {
    const counts = measure(tracks, 10, 3, 60, ['strict']);
    console.log(
      `demo 10000, length 3: ${counts.pairs} pairs, ${counts.exists} with a route, ${counts.falseNo} false "no route", ${counts.wrongRoute} unwalkable routes, slowest search ${Math.round(counts.maxMs)} ms`,
    );
    expect(counts.falseNo).toBe(0);
    expect(counts.wrongRoute).toBe(0);
    expect(counts.maxMs).toBeLessThan(300);
  }, 300_000);
});

describe('a track without a BPM is not a tempo joker', () => {
  function track(id: string, key: { tonic: number; mode: 'minor' | 'major' }, bpm?: number): Track {
    const t: Track = { id, title: id, artist: `Artist ${id}`, key, source: { format: 'csv' }, tags: [], flags: [] };
    if (bpm !== undefined) t.bpm = bpm;
    return t;
  }

  const minor = (tonic: number): { tonic: number; mode: 'minor' } => ({ tonic, mode: 'minor' });

  it('refuses a route whose only bridge is a track with no tempo at all', () => {
    // 128 to 190 BPM is far beyond any pitch range, also at half and double time. The bridge fits
    // both sides on key, and has no BPM of its own, so without the rule it would hide the jump.
    const start = track('start', minor(0), 128);
    const bridge = track('bridge', minor(7));
    const end = track('end', minor(2), 190);
    expect(findRoutes(start, end, 3, [start, bridge, end])).toEqual([]);
  });

  it('still uses a track with no tempo when the tempos on both sides already fit', () => {
    const start = track('start', minor(0), 128);
    const bridge = track('bridge', minor(7));
    const end = track('end', minor(2), 130);
    const routes = findRoutes(start, end, 3, [start, bridge, end]);
    expect(routes).toHaveLength(1);
    expect(routes[0]?.steps.map((s) => s.track.id)).toEqual(['start', 'bridge', 'end']);
  });
});
