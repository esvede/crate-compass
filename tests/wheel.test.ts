import { describe, expect, it } from 'vitest';
import { parseKey } from '../src/core/keys';
import { ALL_KEYS, bestConnections, buildWheelData, connectionPath, keyId, keyPoint, segmentPath } from '../src/core/wheel';
import type { KeyCode, Track } from '../src/core/types';

const k = (text: string): KeyCode => parseKey(text) as KeyCode;

function track(id: string, key: string | null): Track {
  const t: Track = { id, title: id, artist: 'Test', source: { format: 'csv' }, tags: [], flags: [] };
  if (key) t.key = k(key);
  return t;
}

describe('buildWheelData', () => {
  it('has all 24 keys, even empty ones, with a zero count', () => {
    const { counts } = buildWheelData([]);
    expect(counts.size).toBe(24);
    expect([...counts.values()].every((c) => c === 0)).toBe(true);
  });

  it('counts tracks per key and ignores tracks without a key', () => {
    const tracks = [track('a', '8A'), track('b', '8A'), track('c', '9A'), track('d', null)];
    const { counts } = buildWheelData(tracks);
    expect(counts.get(keyId(k('8A')))).toBe(2);
    expect(counts.get(keyId(k('9A')))).toBe(1);
  });

  it('only connects keys that both hold at least one track', () => {
    // 8A and 9A are a step apart (a relation); 8A and 2A are not related at all.
    const tracks = [track('a', '8A'), track('b', '9A')];
    const { connections } = buildWheelData(tracks);
    expect(connections).toHaveLength(1);
    expect(connections[0]).toMatchObject({ weight: 2 });
  });

  it('weighs a connection by how many tracks sit in each of its two keys', () => {
    const tracks = [track('a', '8A'), track('b', '8A'), track('c', '8A'), track('d', '9A')];
    const { connections } = buildWheelData(tracks);
    expect(connections[0]?.weight).toBe(4);
  });

  it('sorts connections heaviest first', () => {
    const tracks = [
      track('a', '8A'),
      track('b', '9A'),
      track('c', '1A'),
      track('d', '1A'),
      track('e', '1A'),
      track('f', '2A'),
      track('g', '2A'),
      track('h', '2A'),
    ];
    const { connections } = buildWheelData(tracks);
    for (let i = 1; i < connections.length; i++) {
      expect(connections[i - 1]?.weight).toBeGreaterThanOrEqual(connections[i]?.weight as number);
    }
  });
});

describe('bestConnections', () => {
  it('never includes the key itself', () => {
    const { counts } = buildWheelData([track('a', '8A'), track('b', '9A'), track('c', '7A')]);
    const best = bestConnections(k('8A'), counts);
    const from = k('8A');
    expect(best.every((b) => !(b.key.tonic === from.tonic && b.key.mode === from.mode))).toBe(true);
  });

  it('only suggests keys that hold tracks, ranked by relation score', () => {
    const { counts } = buildWheelData([track('a', '8A'), track('b', '9A'), track('c', '8B')]);
    const best = bestConnections(k('8A'), counts, 5);
    expect(best.length).toBeGreaterThan(0);
    for (const b of best) expect(counts.get(keyId(b.key))).toBeGreaterThan(0);
    for (let i = 1; i < best.length; i++) {
      expect(best[i - 1]?.relation.score).toBeGreaterThanOrEqual(best[i]?.relation.score as number);
    }
  });

  it('respects the limit', () => {
    const { counts } = buildWheelData(ALL_KEYS.map((key, i) => ({ id: `t${i}`, title: 't', artist: 'a', key, source: { format: 'csv' as const }, tags: [], flags: [] })));
    expect(bestConnections(k('8A'), counts, 3)).toHaveLength(3);
  });
});

describe('wheel geometry', () => {
  const layout = { center: 200, innerR: 110, outerR: 170 };

  it('places relative major and minor keys (same wheel number) at the same angle', () => {
    const minor = keyPoint(k('8A'), layout);
    const major = keyPoint(k('8B'), layout);
    const angleOf = (p: { x: number; y: number }): number => Math.atan2(p.y - layout.center, p.x - layout.center);
    expect(angleOf(minor)).toBeCloseTo(angleOf(major), 5);
  });

  it('spreads all 12 positions of a ring evenly around the circle', () => {
    const points = Array.from({ length: 12 }, (_, i) => keyPoint({ tonic: i, mode: 'major' as const }, layout));
    const distances = points.map((p) => Math.hypot(p.x - layout.center, p.y - layout.center));
    for (const d of distances) expect(d).toBeCloseTo(layout.outerR, 5);
  });

  it('produces a closed SVG path for a segment', () => {
    const d = segmentPath(k('8A'), layout, 40);
    expect(d.startsWith('M ')).toBe(true);
    expect(d.trim().endsWith('Z')).toBe(true);
  });

  it('produces a quadratic path between two keys', () => {
    const d = connectionPath(k('8A'), k('9A'), layout);
    expect(d.startsWith('M ')).toBe(true);
    expect(d).toContain('Q ');
  });
});
