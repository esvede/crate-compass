import { describe, expect, it } from 'vitest';
import { formatKey } from '../src/core/keys';
import { findMatches } from '../src/core/matcher';
import { generateDemoLibrary } from '../src/demo/generate';

describe('demo library', () => {
  const library = generateDemoLibrary();
  const count = <T>(values: T[]): Map<T, number> => values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<T, number>());

  it('has 300 tracks and is the same every time', () => {
    expect(library.tracks).toHaveLength(300);
    expect(generateDemoLibrary()).toEqual(library);
    expect(generateDemoLibrary(300, 7).tracks[0]?.title).not.toBe(library.tracks[0]?.title);
  });

  it('has a realistic spread of keys, tempos, genres and energy', () => {
    const keys = count(library.tracks.flatMap((t) => (t.key ? [formatKey(t.key)] : [])));
    expect(keys.size).toBe(24);
    const minor = library.tracks.filter((t) => t.key?.mode === 'minor').length;
    expect(minor / library.tracks.length).toBeGreaterThan(0.55);
    expect(count(library.tracks.map((t) => t.genre)).size).toBe(12);
    const bpms = library.tracks.flatMap((t) => (t.bpm === undefined ? [] : [t.bpm]));
    expect(Math.min(...bpms)).toBeLessThan(100);
    expect(Math.max(...bpms)).toBeGreaterThan(165);
    expect(count(library.tracks.flatMap((t) => (t.energy === undefined ? [] : [t.energy]))).size).toBe(10);
  });

  it('has the gaps and oddities of a real library, and reports them', () => {
    const { report } = library;
    expect(report.total).toBe(300);
    expect(report.withoutKey).toBeGreaterThan(0);
    expect(report.withoutBpm).toBeGreaterThan(0);
    expect(report.likelyHalfBpm.length).toBeGreaterThan(0);
    expect(report.duplicates).toHaveLength(2);
    expect(report.unreadableRows).toEqual([]);
  });

  it('gives most tracks something to mix into', () => {
    const withKey = library.tracks.filter((t) => t.key && t.bpm);
    const matched = withKey.filter((t) => findMatches(t, library.tracks).length >= 3);
    expect(matched.length / withKey.length).toBeGreaterThan(0.9);
  });

  it('scales to 10,000 tracks with unique ids', () => {
    const big = generateDemoLibrary(10000);
    expect(big.tracks).toHaveLength(10000);
    expect(new Set(big.tracks.map((t) => t.id)).size).toBe(10000);
  });
});
