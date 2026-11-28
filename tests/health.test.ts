import { describe, expect, it } from 'vitest';
import { parseKey } from '../src/core/keys';
import { checkSetHealth } from '../src/core/health';
import type { KeyCode, Track } from '../src/core/types';

function track(id: string, artist: string, key: string | null, bpm?: number, energy?: number): Track {
  const t: Track = { id, title: id, artist, source: { format: 'csv' }, tags: [], flags: [] };
  if (key) t.key = parseKey(key) as KeyCode;
  if (bpm !== undefined) t.bpm = bpm;
  if (energy !== undefined) t.energy = energy;
  return t;
}

function byIdOf(tracks: Track[]): Map<string, Track> {
  return new Map(tracks.map((t) => [t.id, t]));
}

describe('checkSetHealth', () => {
  it('flags two clashing transitions in a row, but not a single one', () => {
    const tracks = [track('a', 'A', '8A', 128), track('b', 'B', '2A', 128), track('c', 'C', '6A', 128), track('d', 'D', '9A', 128)];
    const items = tracks.map((t) => ({ trackId: t.id }));
    const issues = checkSetHealth(items, byIdOf(tracks));
    expect(issues.find((i) => i.type === 'clash-pair')).toMatchObject({ positions: [0, 1, 2] });
  });

  it('does not flag a single clash as a pair, but does not call the set clean either', () => {
    const tracks = [track('a', 'A', '8A', 128), track('b', 'B', '9A', 128), track('c', 'C', '2A', 128), track('d', 'D', '3A', 128)];
    const items = tracks.map((t) => ({ trackId: t.id }));
    const issues = checkSetHealth(items, byIdOf(tracks));
    expect(issues.filter((i) => i.type === 'clash-pair')).toEqual([]);
    expect(issues.find((i) => i.type === 'clash')).toMatchObject({ positions: [1, 2] });
  });

  it('does not treat a missing key as a clash: three keyless tracks are not "two clashing transitions"', () => {
    const tracks = [track('a', 'A', null, 128), track('b', 'B', null, 128), track('c', 'C', null, 128)];
    const items = tracks.map((t) => ({ trackId: t.id }));
    const issues = checkSetHealth(items, byIdOf(tracks));
    expect(issues.filter((i) => i.type === 'clash-pair' || i.type === 'clash')).toEqual([]);
    expect(issues.every((i) => i.type === 'key-unknown')).toBe(true);
    expect(issues).toHaveLength(2);
  });

  it('flags a tempo jump beyond the pitch range', () => {
    const tracks = [track('a', 'A', '8A', 120), track('b', 'B', '8A', 140)];
    const items = tracks.map((t) => ({ trackId: t.id }));
    const issues = checkSetHealth(items, byIdOf(tracks));
    expect(issues.find((i) => i.type === 'bpm-jump')).toMatchObject({ positions: [0, 1] });
  });

  it('flags an energy dip of 3 or more, not a small one', () => {
    const tracks = [track('a', 'A', '8A', 128, 8), track('b', 'B', '9A', 128, 4)];
    const items = tracks.map((t) => ({ trackId: t.id }));
    expect(checkSetHealth(items, byIdOf(tracks)).find((i) => i.type === 'energy-dip')).toBeTruthy();

    const small = [track('a', 'A', '8A', 128, 8), track('b', 'B', '9A', 128, 7)];
    expect(checkSetHealth(small.map((t) => ({ trackId: t.id })), byIdOf(small)).find((i) => i.type === 'energy-dip')).toBeUndefined();
  });

  it('flags the same artist twice in a row', () => {
    const tracks = [track('a', 'Same Artist', '8A', 128), track('b', 'same artist', '9A', 128)];
    const items = tracks.map((t) => ({ trackId: t.id }));
    expect(checkSetHealth(items, byIdOf(tracks)).find((i) => i.type === 'repeat-artist')).toMatchObject({ positions: [0, 1] });
  });

  it('flags a duplicate track anywhere in the set, not just adjacent', () => {
    const a = track('a', 'A', '8A', 128);
    // A different id (as a second playlist entry of the same song would get), same name: still one track.
    const aAgain = { ...track('a2', 'A', '8A', 128), title: a.title };
    const tracks = [a, track('b', 'B', '9A', 128), aAgain];
    const items = tracks.map((t) => ({ trackId: t.id }));
    expect(checkSetHealth(items, byIdOf(tracks)).find((i) => i.type === 'duplicate')).toMatchObject({ positions: [0, 2] });
  });

  it('never calls a set clean while a track is missing from the library', () => {
    const tracks = [track('a', 'A', '8A', 128, 5), track('b', 'B', '9A', 128, 6)];
    const items = [{ trackId: 'a' }, { trackId: 'gone' }, { trackId: 'b' }];
    const issues = checkSetHealth(items, byIdOf(tracks));
    expect(issues.find((i) => i.type === 'missing-track')).toMatchObject({ positions: [1] });
    expect(issues[0]?.message).toContain('Track 2');
  });

  it('reports a clean set with no issues', () => {
    const tracks = [track('a', 'A', '8A', 128, 5), track('b', 'B', '9A', 128, 6)];
    expect(checkSetHealth(tracks.map((t) => ({ trackId: t.id })), byIdOf(tracks))).toEqual([]);
  });
});
