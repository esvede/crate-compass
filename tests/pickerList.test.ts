import { describe, expect, it } from 'vitest';
import { fitIndex, kindBetween, transitionKind } from '../src/core/dig';
import { keyFromWheel } from '../src/core/keys';
import { matchTracks } from '../src/core/matcher';
import { insertTrack } from '../src/core/sets';
import { EMPTY_PICKER_FILTER, pickerList, PICKER_VERB } from '../src/ui/pickerList';
import type { DjSet, Track } from '../src/core/types';

function track(id: string, wheel: number | null, mode: 'minor' | 'major', bpm?: number, extra: Partial<Track> = {}): Track {
  return {
    id,
    title: `Title ${id}`,
    artist: `Artist ${id}`,
    ...(wheel === null ? {} : { key: keyFromWheel(wheel, mode) }),
    ...(bpm === undefined ? {} : { bpm }),
    source: { format: 'csv' },
    tags: [],
    flags: [],
    ...extra,
  };
}

describe('the shared track list', () => {
  const tracks = [
    track('a', 8, 'minor', 124),
    track('b', 9, 'minor', 126, { artist: 'Mosar Rapan' }),
    track('c', null, 'minor', undefined, { title: 'SNARE9', durationSec: 2 }),
    track('d', 2, 'major', 100, { title: 'Moon Dance' }),
  ];

  it('hides samples behind a count until asked for', () => {
    const hidden = pickerList(tracks, EMPTY_PICKER_FILTER);
    expect(hidden.listed.map((t) => t.id)).toEqual(['a', 'b', 'd']);
    expect(hidden.samples).toBe(1);
    const shown = pickerList(tracks, { ...EMPTY_PICKER_FILTER, showSamples: true });
    expect(shown.listed.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('searches the title and the artist, ignoring case', () => {
    expect(pickerList(tracks, { search: 'moon', showSamples: false }).listed.map((t) => t.id)).toEqual(['d']);
    expect(pickerList(tracks, { search: '  RAPAN ', showSamples: false }).listed.map((t) => t.id)).toEqual(['b']);
    expect(pickerList(tracks, { search: 'nothing like it', showSamples: false }).listed).toEqual([]);
  });

  it('says what a click does on each tab', () => {
    expect(PICKER_VERB.dig).toBe('click to dig');
    expect(PICKER_VERB.wheel).toBe('click to select');
    expect(PICKER_VERB.set).toBe('click to add');
  });
});

describe('the colour a row carries', () => {
  const from = track('from', 8, 'minor', 124);
  const library = [
    from,
    track('same', 8, 'minor', 124),
    track('up', 9, 'minor', 124),
    track('boost', 10, 'minor', 124),
    track('rel', 8, 'major', 124),
    track('down', 7, 'minor', 124),
    track('far', 3, 'major', 124),
    track('nokey', null, 'minor', 124, { title: 'No key here' }),
  ];

  it('files every track under the pile it would fall in, from the reference track', () => {
    const index = fitIndex(from, library, 10);
    expect(index.get('same')?.id).toBe('same');
    expect(index.get('up')?.id).toBe('up');
    expect(index.get('boost')?.id).toBe('boost');
    expect(index.get('rel')?.id).toBe('relative');
    expect(index.get('down')?.id).toBe('down');
    expect(index.has('far')).toBe(false);
    expect(index.has('nokey')).toBe(false);
    expect(index.has('from')).toBe(false);
  });

  it('has nothing to colour without a reference track or a key', () => {
    expect(fitIndex(null, library, 10).size).toBe(0);
    expect(fitIndex(track('k', null, 'minor'), library, 10).size).toBe(0);
  });

  it('names the jump between two keys, for the wheel and the trail', () => {
    expect(kindBetween(keyFromWheel(8, 'minor'), keyFromWheel(9, 'minor'))?.id).toBe('up');
    expect(kindBetween(keyFromWheel(8, 'minor'), keyFromWheel(3, 'major'))).toBeNull();
    expect(kindBetween(undefined, keyFromWheel(3, 'major'))).toBeNull();
  });
});

describe('the join between two tracks of a set', () => {
  const a = track('a', 8, 'minor', 124);

  it('uses the colour and mark of the pile the jump would be', () => {
    const next = matchTracks(a, track('b', 9, 'minor', 124));
    expect(transitionKind(next)).toMatchObject({ kind: { id: 'up', tag: '+1' }, pitched: false });
  });

  it('marks a fit that only works with a pitch change, and a clash', () => {
    expect(transitionKind(null)).toEqual({ kind: null, pitched: false });
    const noKey = { key: null, pitchTip: { pitchPercent: 6 } };
    expect(transitionKind(noKey)).toEqual({ kind: null, pitched: true });
  });
});

describe('adding to a set at a place', () => {
  const set: DjSet = { id: 's', name: 'Set', items: [{ trackId: 'a' }, { trackId: 'b' }] };

  it('puts a dropped track between two rows, and clamps to the ends', () => {
    expect(insertTrack(set, 'x', 1).items.map((i) => i.trackId)).toEqual(['a', 'x', 'b']);
    expect(insertTrack(set, 'x', 0).items.map((i) => i.trackId)).toEqual(['x', 'a', 'b']);
    expect(insertTrack(set, 'x', 99).items.map((i) => i.trackId)).toEqual(['a', 'b', 'x']);
    expect(insertTrack(set, 'x', -3).items.map((i) => i.trackId)).toEqual(['x', 'a', 'b']);
  });

  it('allows the same track twice and leaves the set it was given alone', () => {
    const next = insertTrack(set, 'a', 2);
    expect(next.items.map((i) => i.trackId)).toEqual(['a', 'b', 'a']);
    expect(set.items).toHaveLength(2);
  });
});
