/* eslint-disable no-console -- the measured numbers are the point of this file: a fix round is
   judged on them, so they are printed, not hidden behind a passing assertion. */
import { describe, expect, it } from 'vitest';
import { findMatches, isAcceptableMatch, isSameTrack, matchTracks } from '../src/core/matcher';
import { compareBpm } from '../src/core/pitch';
import { findRoutes } from '../src/core/route';
import type { Track } from '../src/core/types';
import { generateDemoLibrary } from '../src/demo/generate';

/**
 * The bridge tool is a beam search, so it can in principle miss a route that exists. This measures
 * exactly that, against a full search over the demo library a DJ actually sees when they press
 * "Try the demo library": every pair below is one the user could ask for.
 *
 * A false "no route" is the failure that matters: the app says it found nothing while a usable
 * route is sitting in the library. The other direction (the beam returning a route) is checked by
 * re-walking every step of every route it returns.
 */

const RANGE = 10;

/** The tempo rule the router uses: a track without a BPM does not reset the tempo of the chain. */
function tempoReachable(from: number | undefined, to: number | undefined): boolean {
  if (from === undefined || to === undefined) return true;
  const match = compareBpm(from, to, RANGE);
  return match === null || Math.abs(match.pitchPercent) <= RANGE + 1e-9;
}

function edge(from: Track, to: Track): boolean {
  const match = matchTracks(from, to, { pitchRange: RANGE });
  return match !== null && isAcceptableMatch(match, { pitchRange: RANGE });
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

function measure(tracks: Track[], length: number, pairCount: number, seed = 7): Counts {
  const neighbourCache = new Map<string, Track[]>();
  const neighbours = (t: Track): Track[] => {
    let list = neighbourCache.get(t.id);
    if (!list) {
      list = findMatches(t, tracks, { pitchRange: RANGE }).map((m) => m.track);
      neighbourCache.set(t.id, list);
    }
    return list;
  };

  /** Full search for a route of this length, with the same tempo chaining rule the router uses. */
  const exists = (a: Track, b: Track): boolean => {
    for (const m1 of neighbours(a)) {
      if (isSameTrack(m1, b) || !tempoReachable(a.bpm, m1.bpm)) continue;
      const bpm1 = m1.bpm ?? a.bpm;
      if (length === 3) {
        if (edge(m1, b) && tempoReachable(bpm1, b.bpm)) return true;
        continue;
      }
      for (const m2 of neighbours(m1)) {
        if (isSameTrack(m2, a) || isSameTrack(m2, b) || isSameTrack(m2, m1)) continue;
        if (!tempoReachable(bpm1, m2.bpm)) continue;
        const bpm2 = m2.bpm ?? bpm1;
        if (edge(m2, b) && tempoReachable(bpm2, b.bpm)) return true;
      }
    }
    return false;
  };

  const random = seeded(seed);
  const counts: Counts = { pairs: 0, exists: 0, falseNo: 0, wrongRoute: 0, maxMs: 0 };
  for (let i = 0; i < pairCount; i++) {
    const a = tracks[Math.floor(random() * tracks.length)] as Track;
    const b = tracks[Math.floor(random() * tracks.length)] as Track;
    if (isSameTrack(a, b)) continue;
    counts.pairs++;
    const begin = performance.now();
    const routes = findRoutes(a, b, length, tracks, { pitchRange: RANGE });
    counts.maxMs = Math.max(counts.maxMs, performance.now() - begin);
    const found = routes.length > 0;
    if (exists(a, b)) {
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
        walkable = edge(from, to) && tempoReachable(bpm, to.bpm);
        bpm = to.bpm ?? bpm;
      }
      if (!walkable) counts.wrongRoute++;
    }
  }
  return counts;
}

describe('the bridge against a full search of the demo library', () => {
  const tracks = generateDemoLibrary(300).tracks.filter((t) => t.key);

  it.each([3, 4])('never says no route where one exists, at length %i', (length) => {
    const counts = measure(tracks, length, 400);
    // Logged on purpose: this is the number the fix rounds are measured by.
    console.log(
      `demo 300, length ${length}: ${counts.pairs} pairs, ${counts.exists} with a route, ${counts.falseNo} false "no route", ${counts.wrongRoute} unwalkable routes, slowest search ${Math.round(counts.maxMs)} ms`,
    );
    expect(counts.pairs).toBeGreaterThan(300);
    expect(counts.exists).toBeGreaterThan(100);
    expect(counts.falseNo).toBe(0);
    expect(counts.wrongRoute).toBe(0);
  }, 60_000);
});

describe('the bridge at 10,000 tracks', () => {
  const tracks = generateDemoLibrary(10000).tracks.filter((t) => t.key);

  it('never says no route where one exists at length 3, and stays under 300 ms', () => {
    const counts = measure(tracks, 3, 60);
    console.log(
      `demo 10000, length 3: ${counts.pairs} pairs, ${counts.exists} with a route, ${counts.falseNo} false "no route", ${counts.wrongRoute} unwalkable routes, slowest search ${Math.round(counts.maxMs)} ms`,
    );
    expect(counts.falseNo).toBe(0);
    expect(counts.wrongRoute).toBe(0);
    expect(counts.maxMs).toBeLessThan(300);
  }, 180_000);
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
