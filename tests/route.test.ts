import { describe, expect, it } from 'vitest';
import { parseKey } from '../src/core/keys';
import { isSameTrack, matchTracks } from '../src/core/matcher';
import { findRoutes } from '../src/core/route';
import type { KeyCode, Track } from '../src/core/types';

function track(id: string, key: string | null, bpm = 128, energy?: number): Track {
  const t: Track = { id, title: id, artist: `Artist ${id}`, source: { format: 'csv' }, tags: [], flags: [] };
  if (key) t.key = parseKey(key) as KeyCode;
  t.bpm = bpm;
  if (energy !== undefined) t.energy = energy;
  return t;
}

describe('findRoutes', () => {
  // A full ring of minor keys around the wheel: each is one step from the next, so a route can
  // walk around it in either direction.
  const ring = Array.from({ length: 12 }, (_, i) => track(`k${i + 1}`, `${i + 1}A`));

  it('finds a direct route when the two tracks already fit (length 2)', () => {
    const routes = findRoutes(ring[0] as Track, ring[1] as Track, 2, ring);
    expect(routes).toHaveLength(1);
    expect(routes[0]?.steps.map((s) => s.track.id)).toEqual(['k1', 'k2']);
    expect(routes[0]?.steps[1]?.transition?.key?.type).toBe('step-up');
  });

  it('bridges two tracks that do not fit directly, through the keys in between', () => {
    const routes = findRoutes(ring[0] as Track, ring[3] as Track, 4, ring);
    expect(routes.length).toBeGreaterThan(0);
    const best = routes[0] as { steps: { track: Track }[] };
    expect(best.steps[0]?.track.id).toBe('k1');
    expect(best.steps[best.steps.length - 1]?.track.id).toBe('k4');
    expect(best.steps).toHaveLength(4);
    // every step in between must actually be usable: no repeats, no revisiting the endpoints early
    const ids = best.steps.map((s) => s.track.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('offers more than one alternative when more than one route exists', () => {
    const routes = findRoutes(ring[0] as Track, ring[4] as Track, 5, ring, {}, 3);
    expect(routes.length).toBeGreaterThan(1);
    expect(routes.every((r) => r.steps.length === 5)).toBe(true);
    // best first
    for (let i = 1; i < routes.length; i++) expect(routes[i]?.cost).toBeGreaterThanOrEqual(routes[i - 1]?.cost as number);
  });

  it('reports no route when the library has too few tracks to fill the requested length', () => {
    const small = [ring[0] as Track, ring[6] as Track];
    // 6A to 12A do not fit directly, and there are no other tracks to bridge through.
    expect(findRoutes(small[0] as Track, small[1] as Track, 4, small)).toEqual([]);
  });

  it('reports no route when the two tracks cannot be bridged at all', () => {
    const isolatedEnd = track('isolated', null); // no key: can never be matched into
    expect(findRoutes(ring[0] as Track, isolatedEnd, 3, [...ring, isolatedEnd])).toEqual([]);
  });

  it('rejects a length under 2 and a route to the same track', () => {
    expect(findRoutes(ring[0] as Track, ring[1] as Track, 1, ring)).toEqual([]);
    expect(findRoutes(ring[0] as Track, ring[0] as Track, 3, ring)).toEqual([]);
  });

  it('rejects the final hop when the tempo is beyond the pitch range, even though the key fits', () => {
    // 8A -> 9A -> 10A all fit by key; the only intermediate track available makes the last hop a
    // 128 to 200 BPM jump, nowhere near the default 10% pitch range even at double time.
    const start = track('s', '8A', 128);
    const mid = track('m', '9A', 128);
    const end = track('e', '10A', 200);
    expect(findRoutes(start, end, 3, [start, mid, end])).toEqual([]);
  });

  describe('against an exhaustive search, with one key heavily over-represented', () => {
    // A library shaped like a real one often is: dozens of tracks share the most common key, with
    // just a few tracks bridging towards less common ones. A beam search that always prefers the
    // free (same-key) option floods its beam with this cluster and never tries the bridge at all.
    function clusterLibrary(): Track[] {
      const cluster = Array.from({ length: 40 }, (_, i) => track(`cluster${i}`, '8A'));
      const bridgeA = track('bridgeA', '9A');
      const bridgeB = track('bridgeB', '10A');
      const bridgeC = track('bridgeC', '11A');
      const start = track('start', '8A');
      const end = track('end', '12A');
      return [start, end, bridgeA, bridgeB, bridgeC, ...cluster];
    }

    /** First-found depth-first search over every ordering: the ground truth to compare the beam
     * search against. Only tractable because this library is small. */
    function exhaustiveRouteExists(start: Track, end: Track, length: number, library: readonly Track[]): boolean {
      const pool = library.filter((t) => !isSameTrack(t, start) && !isSameTrack(t, end));
      const target = length - 2;
      if (target < 0) return false;
      if (target === 0) return matchTracks(start, end) !== null;
      const used = new Array(pool.length).fill(false) as boolean[];
      const search = (last: Track, depth: number): boolean => {
        if (depth === target) return matchTracks(last, end) !== null;
        for (let i = 0; i < pool.length; i++) {
          if (used[i]) continue;
          const candidate = pool[i] as Track;
          if (!matchTracks(last, candidate)) continue;
          used[i] = true;
          if (search(candidate, depth + 1)) return true;
          used[i] = false;
        }
        return false;
      };
      return search(start, 0);
    }

    const library = clusterLibrary();
    const start = library.find((t) => t.id === 'start') as Track;
    const end = library.find((t) => t.id === 'end') as Track;

    it.each([3, 4, 5, 6])('agrees with the exhaustive search at length %i', (length) => {
      const exhaustive = exhaustiveRouteExists(start, end, length, library);
      const beam = findRoutes(start, end, length, library);
      expect(beam.length > 0).toBe(exhaustive);
    });
  });
});
