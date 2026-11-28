import { describe, expect, it } from 'vitest';
import { formatKey } from '../src/core/keys';
import {
  applyManualEdit,
  applyManualEditToLibrary,
  parseManualBpmInput,
  parseManualKeyInput,
  parseManualPositionInput,
  parseManualRecordInput,
  parseManualSideInput,
} from '../src/core/trackEdit';
import { groupByRelease, releaseKey } from '../src/core/vinyl';
import type { ImportReport, Library, Track } from '../src/core/types';

describe('parseManualKeyInput', () => {
  it('reads the same notations the importers read', () => {
    expect(formatKey(parseManualKeyInput('8A') as never)).toBe('8A');
    expect(formatKey(parseManualKeyInput('Am') as never)).toBe('8A');
    expect(formatKey(parseManualKeyInput('A minor') as never)).toBe('8A');
    expect(formatKey(parseManualKeyInput('1m') as never)).toBe('8A');
  });

  it('rejects text that is not a key', () => {
    expect(parseManualKeyInput('nope')).toBeNull();
    expect(parseManualKeyInput('')).toBeNull();
  });
});

describe('parseManualBpmInput', () => {
  it('accepts a plausible tempo, with a comma decimal', () => {
    expect(parseManualBpmInput('128')).toBe(128);
    expect(parseManualBpmInput('128,5')).toBe(128.5);
  });

  it('rejects empty text and values outside a plausible range', () => {
    expect(parseManualBpmInput('')).toBeNull();
    expect(parseManualBpmInput('  ')).toBeNull();
    expect(parseManualBpmInput('10')).toBeNull();
    expect(parseManualBpmInput('500')).toBeNull();
    expect(parseManualBpmInput('abc')).toBeNull();
  });

  it('rejects hex and exponent notation, which Number() would happily accept', () => {
    // Number('0x80') is 128 and Number('1e2') is 100: neither is a tempo anyone typed on purpose.
    expect(parseManualBpmInput('0x80')).toBeNull();
    expect(parseManualBpmInput('1e2')).toBeNull();
    expect(parseManualBpmInput('1.28e2')).toBeNull();
    expect(parseManualBpmInput('0b10000000')).toBeNull();
    expect(parseManualBpmInput('Infinity')).toBeNull();
    expect(parseManualBpmInput('-128')).toBeNull();
  });
});

describe('vinyl entry', () => {
  it('reads a side, a position and a record name, and refuses the rest', () => {
    expect(parseManualSideInput(' a ')).toBe('A');
    expect(parseManualSideInput('AA')).toBe('AA');
    expect(parseManualSideInput('A1')).toBeNull();
    expect(parseManualSideInput('')).toBeNull();

    expect(parseManualPositionInput(' 2 ')).toBe('2');
    expect(parseManualPositionInput('02')).toBe('2');
    expect(parseManualPositionInput('A2')).toBeNull();

    expect(parseManualRecordInput('  Blue   Lines ')).toBe('Blue Lines');
    expect(parseManualRecordInput('')).toBeNull();
    expect(parseManualRecordInput('x'.repeat(121))).toBeNull();
  });

  it('puts a track on a record, and two tracks typed under the same name land on the same one', () => {
    const a = applyManualEdit(track({ id: 'a' }), { vinyl: { side: 'A', position: '1', record: 'Blue Lines' } });
    const b = applyManualEdit(track({ id: 'b' }), { vinyl: { side: 'B', position: '2', record: 'blue lines' } });
    expect(a.vinyl).toMatchObject({ side: 'A', position: '1' });
    expect(a.album).toBe('Blue Lines');
    expect(a.flags).toContain('manual-entry');
    expect(releaseKey(a)).toBe(releaseKey(b));

    const grouped = groupByRelease([a, b]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.tracks.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('keeps the album from the file and the record it was imported as', () => {
    const imported = track({
      id: 'a',
      album: 'Tidewater Notes',
      source: { format: 'discogs-csv', discogsId: '90000001' },
    });
    const edited = applyManualEdit(imported, { vinyl: { record: 'Untitled' } });
    expect(edited.album).toBe('Tidewater Notes');
    expect(edited.vinyl?.record).toBe('Untitled');
    // The record it came in as is the record it stays: the typed name is not its identity.
    expect(releaseKey(edited)).toBe('discogs:90000001');
    expect(groupByRelease([edited])[0]?.title).toBe('Untitled');
  });

  it('never merges two different records that happen to share a name', () => {
    const one = applyManualEdit(
      track({ id: 'a', album: 'One', source: { format: 'discogs-csv', discogsId: '1' } }),
      { vinyl: { record: 'Untitled' } },
    );
    const other = applyManualEdit(
      track({ id: 'b', album: 'Other', source: { format: 'discogs-csv', discogsId: '2' } }),
      { vinyl: { record: 'Untitled' } },
    );
    expect(groupByRelease([one, other])).toHaveLength(2);
  });

  it('still gives a track with nothing to go on a record of its own name', () => {
    const t = applyManualEdit(track({ id: 'a' }), { vinyl: { record: 'White Label' } });
    expect(t.album).toBe('White Label');
    expect(releaseKey(t)).toBe('manual:white label');
  });

  it('keeps the vinyl fields already there when only one of them is entered', () => {
    const t = applyManualEdit(track({ vinyl: { side: 'A', rpm: 45 } }), { vinyl: { position: '3' } });
    expect(t.vinyl).toMatchObject({ side: 'A', rpm: 45, position: '3' });
  });
});

function track(overrides: Partial<Track> = {}): Track {
  return { id: 't1', title: 'A track', artist: 'An artist', source: { format: 'csv' }, tags: [], flags: ['missing-key', 'missing-bpm'], ...overrides };
}

describe('applyManualEdit', () => {
  it('sets the key and clears the flags that said it was missing or unreadable', () => {
    const t = track({ flags: ['missing-key', 'unreadable-key'] });
    const key = parseManualKeyInput('8A') as never;
    const next = applyManualEdit(t, { key });
    expect(next.key).toBe(key);
    expect(next.flags).not.toContain('missing-key');
    expect(next.flags).not.toContain('unreadable-key');
    expect(next.flags).toContain('manual-entry');
  });

  it('sets the BPM and clears the half/double BPM guesses', () => {
    const t = track({ flags: ['missing-bpm', 'bpm-maybe-half'] });
    const next = applyManualEdit(t, { bpm: 128 });
    expect(next.bpm).toBe(128);
    expect(next.flags).not.toContain('missing-bpm');
    expect(next.flags).not.toContain('bpm-maybe-half');
    expect(next.flags).toContain('manual-entry');
  });

  it('only adds the manual-entry flag once', () => {
    const t = track({ flags: ['manual-entry'] });
    const next = applyManualEdit(t, { bpm: 128 });
    expect(next.flags.filter((f) => f === 'manual-entry')).toHaveLength(1);
  });

  it('leaves the other field alone when only one is edited', () => {
    const t = track({ bpm: 120, flags: ['missing-key'] });
    const next = applyManualEdit(t, { key: parseManualKeyInput('8A') as never });
    expect(next.bpm).toBe(120);
  });
});

function library(tracks: Track[]): Library {
  const report: ImportReport = {
    format: 'csv',
    total: tracks.length,
    withoutKey: tracks.filter((t) => !t.key).length,
    withoutBpm: tracks.filter((t) => t.bpm === undefined).length,
    unreadableKeys: tracks.filter((t) => t.flags.includes('unreadable-key')).length,
    ambiguousKeys: 0,
    likelyHalfBpm: tracks.filter((t) => t.flags.includes('bpm-maybe-half')).map((t) => t.id),
    likelyDoubleBpm: [],
    duplicates: [],
    unreadableRows: [],
  };
  return { id: 'lib', name: 'Lib', importedAt: new Date().toISOString(), tracks, report };
}

describe('applyManualEditToLibrary', () => {
  it('updates the track and keeps the report counts in step', () => {
    const a = track({ id: 'a', flags: ['missing-key'] });
    const b = track({ id: 'b', bpm: 70, flags: ['bpm-maybe-half'] });
    const lib = library([a, b]);
    expect(lib.report.withoutKey).toBe(2);
    expect(lib.report.likelyHalfBpm).toEqual(['b']);

    const edited = applyManualEditToLibrary(lib, 'a', { key: parseManualKeyInput('8A') as never });
    expect(edited.report.withoutKey).toBe(1);
    expect(edited.tracks.find((t) => t.id === 'a')?.flags).toContain('manual-entry');

    const editedBpm = applyManualEditToLibrary(edited, 'b', { bpm: 140 });
    expect(editedBpm.report.likelyHalfBpm).toEqual([]);
    expect(editedBpm.tracks.find((t) => t.id === 'b')?.bpm).toBe(140);
  });
});
