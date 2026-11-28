import { describe, expect, it } from 'vitest';
import { groupByRelease, releaseKey, vinylTransitionNote } from '../src/core/vinyl';
import type { Track } from '../src/core/types';

function track(id: string, overrides: Partial<Track> = {}): Track {
  return { id, title: id, artist: 'An artist', source: { format: 'discogs-csv' }, tags: [], flags: [], ...overrides };
}

describe('releaseKey', () => {
  it('is null for a track with no vinyl information', () => {
    expect(releaseKey(track('a'))).toBeNull();
  });

  it('prefers an explicit releaseId', () => {
    const t = track('a', { vinyl: { releaseId: 'rel-1' }, catalogNumber: 'CAT 1', source: { format: 'csv', discogsId: 'd1' } });
    expect(releaseKey(t)).toBe('rel-1');
  });

  it('falls back to the Discogs id, then the catalogue number', () => {
    expect(releaseKey(track('a', { vinyl: {}, source: { format: 'discogs-csv', discogsId: 'd1' } }))).toBe('discogs:d1');
    expect(releaseKey(track('a', { vinyl: {}, catalogNumber: 'CAT 1' }))).toBe('catalog:CAT 1');
  });
});

describe('groupByRelease', () => {
  it('groups several tracks sharing one record, ordered by side then position', () => {
    const tracks = [
      track('a', { title: 'Side B track 1', album: 'The Record', vinyl: { releaseId: 'r1', side: 'B', position: '1' } }),
      track('b', { title: 'Side A track 2', album: 'The Record', vinyl: { releaseId: 'r1', side: 'A', position: '2' } }),
      track('c', { title: 'Side A track 1', album: 'The Record', vinyl: { releaseId: 'r1', side: 'A', position: '1' } }),
      track('d', { title: 'Digital only' }),
    ];
    const groups = groupByRelease(tracks);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.tracks.map((t) => t.id)).toEqual(['c', 'b', 'a']);
    expect(groups[0]?.title).toBe('The Record');
  });

  it('keeps separate records separate', () => {
    const tracks = [
      track('a', { album: 'Record One', vinyl: { releaseId: 'r1' } }),
      track('b', { album: 'Record Two', vinyl: { releaseId: 'r2' } }),
    ];
    expect(groupByRelease(tracks)).toHaveLength(2);
  });
});

describe('vinylTransitionNote', () => {
  it('suggests a flip when the next track is the other side of the same record', () => {
    const from = track('a', { vinyl: { releaseId: 'r1', side: 'A' } });
    const to = track('b', { vinyl: { releaseId: 'r1', side: 'B' } });
    expect(vinylTransitionNote(from, to)).toBe('Flip to side B.');
  });

  it('suggests a record change when the next track is a different record', () => {
    const from = track('a', { vinyl: { releaseId: 'r1', side: 'A' } });
    const to = track('b', { vinyl: { releaseId: 'r2', side: 'A' } });
    expect(vinylTransitionNote(from, to)).toBe('Change record.');
  });

  it('says nothing for two tracks on the same side, or when either track is not on vinyl', () => {
    const sameSide = track('a', { vinyl: { releaseId: 'r1', side: 'A' } });
    const sameSide2 = track('b', { vinyl: { releaseId: 'r1', side: 'A' } });
    expect(vinylTransitionNote(sameSide, sameSide2)).toBeNull();
    expect(vinylTransitionNote(track('a'), track('b', { vinyl: { releaseId: 'r1' } }))).toBeNull();
  });
});
