import { describe, expect, it } from 'vitest';
import { parseKey } from '../src/core/keys';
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
});
