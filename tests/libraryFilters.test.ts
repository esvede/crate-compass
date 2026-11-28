import { describe, expect, it } from 'vitest';
import { parseKey } from '../src/core/keys';
import { keyId } from '../src/core/wheel';
import { EMPTY_FILTERS, filterTracks } from '../src/ui/libraryFilters';
import type { Track } from '../src/core/types';

function track(partial: Partial<Track> & { id: string }): Track {
  return { title: 'Title', artist: 'Artist', source: { format: 'csv' }, tags: [], flags: [], ...partial };
}

const TRACKS: Track[] = [
  track({ id: 't1', title: 'Glass Harbour', artist: 'Velmora Kast', genre: 'House', bpm: 124, energy: 6, rating: 4, key: parseKey('8A') as NonNullable<ReturnType<typeof parseKey>>, tags: ['warmup'] }),
  track({ id: 't2', title: 'Slow Orbit', artist: 'Tessa Quill', genre: 'Techno', bpm: 140, energy: 9, rating: 2, key: parseKey('9A') as NonNullable<ReturnType<typeof parseKey>>, flags: ['missing-bpm'] }),
  track({ id: 't3', title: 'Low Static', artist: 'Glass Harbour', genre: 'House', bpm: 122, flags: ['missing-key'] }),
];

describe('filterTracks', () => {
  it('returns everything for the empty filter set', () => {
    expect(filterTracks(TRACKS, EMPTY_FILTERS)).toHaveLength(3);
  });

  it('matches search against title or artist, case insensitively', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, search: 'glass' }).map((t) => t.id)).toEqual(['t1', 't3']);
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, search: 'TESSA' }).map((t) => t.id)).toEqual(['t2']);
  });

  it('filters by BPM range, excluding tracks without a BPM', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, bpmMin: 123, bpmMax: 135 }).map((t) => t.id)).toEqual(['t1']);
  });

  it('filters by a single key', () => {
    const id = keyId(parseKey('9A') as NonNullable<ReturnType<typeof parseKey>>);
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, keyId: id }).map((t) => t.id)).toEqual(['t2']);
  });

  it('filters by energy range', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, energyMin: 7 }).map((t) => t.id)).toEqual(['t2']);
  });

  it('filters by genre', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, genre: 'House' }).map((t) => t.id)).toEqual(['t1', 't3']);
  });

  it('filters by minimum rating', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, ratingMin: 3 }).map((t) => t.id)).toEqual(['t1']);
  });

  it('filters by tag, used as a stand-in for a playlist', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, tag: 'warm' }).map((t) => t.id)).toEqual(['t1']);
  });

  it('filters by flags with OR semantics across the selected flags', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, flags: ['missing-bpm', 'missing-key'] }).map((t) => t.id)).toEqual(['t2', 't3']);
  });

  it('combines filters with AND semantics', () => {
    expect(filterTracks(TRACKS, { ...EMPTY_FILTERS, genre: 'House', search: 'orbit' })).toHaveLength(0);
  });
});
