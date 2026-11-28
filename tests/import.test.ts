import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatKey } from '../src/core/keys';
import type { KeyCode } from '../src/core/types';
import { buildLibrary, decodeFile, detectFormat, guessCsvMapping, ImportError, importCsv, importText, parseCsv, prepareImport } from '../src/import';
import type { ParsedImport } from '../src/import';

const fixture = (name: string): string => decodeFile(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const keys = (parsed: ParsedImport): (string | null)[] => parsed.tracks.map((t) => (t.key ? formatKey(t.key as KeyCode) : null));
const titles = (parsed: ParsedImport): string[] => parsed.tracks.map((t) => t.title);

describe('format detection by content', () => {
  const cases: [string, string][] = [
    ['rekordbox.xml', 'rekordbox-xml'],
    ['traktor.nml', 'traktor-nml'],
    ['virtualdj.xml', 'virtualdj-xml'],
    ['library.csv', 'csv'],
    ['library-semicolon.csv', 'csv'],
    ['no-header.csv', 'csv'],
    ['discogs.csv', 'discogs-csv'],
    ['playlist.m3u8', 'm3u'],
    ['playlist-plain.m3u', 'm3u'],
  ];
  it.each(cases)('%s is %s', (file, format) => {
    expect(detectFormat(fixture(file))).toBe(format);
  });

  it('rejects empty, binary and unknown XML content with a clear message', () => {
    expect(() => detectFormat('  \n ')).toThrow(ImportError);
    expect(() => detectFormat('ID3\u0000\u0003\u0000binary')).toThrow(/not text/);
    expect(() => detectFormat(fixture('unknown.xml'))).toThrow(/not a rekordbox, Traktor or VirtualDJ library/);
  });
});

describe('rekordbox XML', () => {
  const parsed = importText(fixture('rekordbox.xml'));

  it('imports tracks and skips sampler and demo sounds', () => {
    expect(titles(parsed)).toEqual(['Glass Harbour', 'Paper Lanterns & Rain', 'Slow Orbit', 'Brass Meridian', 'Night Ferry']);
  });

  it('reads the fields', () => {
    expect(parsed.tracks[0]).toEqual({
      title: 'Glass Harbour',
      artist: 'Velmora Kast',
      album: 'Tidewater Notes',
      genre: 'Deep House',
      bpm: 122,
      key: { tonic: 9, mode: 'minor' },
      rating: 4,
      durationSec: 372,
      label: 'Quiet Pylon',
      year: 2021,
      source: { format: 'rekordbox-xml', path: '/Users/demo/Music/Velmora Kast - Glass Harbour.mp3' },
      tags: [],
    });
    expect(parsed.tracks[1]?.bpm).toBe(132.5);
    expect(parsed.tracks[1]?.source.path).toBe('/Users/demo/Music/a>b.mp3');
  });

  it('normalises keys and marks what is missing or unreadable', () => {
    expect(keys(parsed)).toEqual(['8A', '8A', '11A', null, null]);
    expect(parsed.tracks[2]?.bpm).toBeUndefined();
    expect(parsed.tracks[4]?.unreadableKey).toBe(true);
    expect(parsed.unreadableRows).toEqual([{ row: 6, reason: 'Track without a title' }]);
  });

  it('rejects a cut off file', () => {
    expect(() => importText(fixture('rekordbox-malformed.xml'))).toThrow(ImportError);
    expect(() => importText(fixture('rekordbox-malformed.xml'))).toThrow(/cut off/);
  });

  it('rejects a file without a collection', () => {
    expect(() => importText('<DJ_PLAYLISTS Version="1.0.0"></DJ_PLAYLISTS>')).toThrow(/COLLECTION/);
  });
});

describe('Traktor NML', () => {
  const parsed = importText(fixture('traktor.nml'));

  it('imports entries', () => {
    expect(titles(parsed)).toEqual(['Copper Thread', 'Salt Line', 'Index Wins', 'No Analysis']);
    expect(parsed.tracks[0]).toEqual({
      title: 'Copper Thread',
      artist: 'Mirelle Oost',
      album: 'Loom',
      genre: 'Tech House',
      bpm: 126,
      key: { tonic: 9, mode: 'minor' },
      rating: 3,
      durationSec: 398,
      label: 'Sandbar Audio',
      year: 2022,
      source: { format: 'traktor-nml', path: 'Macintosh HD/Music/House/Mirelle Oost - Copper Thread.mp3' },
      tags: [],
    });
  });

  it('reads Open Key text and the key index, the index first', () => {
    expect(keys(parsed)).toEqual(['8A', '1B', '8B', null]);
    expect(parsed.unreadableRows).toEqual([{ row: 5, reason: 'Entry without a title' }]);
  });

  it('rejects a damaged file', () => {
    expect(() => importText(fixture('traktor-malformed.nml'))).toThrow(/does not close/);
  });
});

describe('VirtualDJ database XML', () => {
  const parsed = importText(fixture('virtualdj.xml'));

  it('imports songs and converts beat length to BPM', () => {
    expect(parsed.tracks[0]).toEqual({
      title: 'Tin Sky',
      artist: 'Arlo Venn',
      album: 'Weathervane',
      genre: 'Drum & Bass',
      bpm: 174,
      key: { tonic: 5, mode: 'minor' },
      rating: 4,
      durationSec: 291,
      year: 2020,
      source: { format: 'virtualdj-xml', path: 'C:\\Music\\Arlo Venn - Tin Sky.mp3' },
      tags: [],
    });
  });

  it('falls back to the scan data and the file name', () => {
    expect(parsed.tracks[1]).toMatchObject({ title: 'Low Tide Motel', artist: 'Sable Ines', bpm: 128 });
    expect(keys(parsed)).toEqual(['4A', '11B', null]);
    expect(parsed.tracks[2]).toMatchObject({ title: 'untagged', artist: '' });
    expect(parsed.unreadableRows).toEqual([{ row: 4, reason: 'Song without a title or file name' }]);
  });

  it('rejects a damaged file', () => {
    expect(() => importText(fixture('virtualdj-malformed.xml'))).toThrow(ImportError);
  });
});

describe('CSV', () => {
  it('guesses the columns from the header', () => {
    const table = parseCsv(fixture('library.csv'));
    expect(table.hasHeader).toBe(true);
    expect(guessCsvMapping(table)).toEqual({
      title: 0, artist: 1, bpm: 2, key: 3, genre: 4, energy: 5, album: 6, duration: 7, rating: 8, label: null, year: 9, path: null,
    });
  });

  it('stops for confirmation and imports with the confirmed mapping', () => {
    const prepared = prepareImport(fixture('library.csv'));
    if (prepared.kind !== 'csv') throw new Error('expected a CSV');
    const parsed = importCsv(prepared.table, prepared.mapping);
    expect(titles(parsed)).toEqual([
      'Glass Harbour', 'Comma, Then Quiet', 'She Said "Later"', 'Brass Meridian', 'Night Ferry', 'Strange Key', 'glass harbour',
    ]);
    expect(keys(parsed)).toEqual(['8A', '8A', '11A', null, '12B', null, '8A']);
    expect(parsed.tracks[0]).toEqual({
      title: 'Glass Harbour',
      artist: 'Velmora Kast',
      album: 'Tidewater Notes',
      genre: 'Deep House',
      bpm: 122,
      key: { tonic: 9, mode: 'minor' },
      energy: 5,
      rating: 4,
      durationSec: 372,
      year: 2021,
      source: { format: 'csv' },
      tags: [],
    });
    expect(parsed.tracks[5]?.unreadableKey).toBe(true);
    expect(parsed.unreadableRows).toEqual([{ row: 8, reason: 'Row without a title' }]);
  });

  it('lets the user change the mapping', () => {
    const table = parseCsv(fixture('library.csv'));
    const mapping = { ...guessCsvMapping(table), title: 1, artist: 0 };
    expect(importCsv(table, mapping).tracks[0]).toMatchObject({ title: 'Velmora Kast', artist: 'Glass Harbour' });
    expect(() => importCsv(table, { ...mapping, title: null })).toThrow(/title/);
  });

  it('reads semicolons, Dutch headers, decimal commas and CRLF', () => {
    const table = parseCsv(fixture('library-semicolon.csv'));
    expect(table.delimiter).toBe(';');
    const parsed = importCsv(table, guessCsvMapping(table));
    expect(parsed.tracks).toHaveLength(2);
    expect(parsed.tracks[1]).toMatchObject({ title: 'Zoutlijn', artist: 'Corvin Daal', bpm: 134.5, durationSec: 421 });
    expect(keys(parsed)).toEqual(['8A', '11A']);
  });

  it('reads a tab separated playlist export in UTF-16', () => {
    const text = '#\tTrack Title\tArtist\tBPM\tKey\r\n1\tGlass Harbour\tVelmora Kast\t122.00\t8A\r\n';
    const bytes = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...text].map((c) => c.charCodeAt(0))).buffer)]);
    const parsed = importText(decodeFile(bytes));
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0]).toMatchObject({ title: 'Glass Harbour', artist: 'Velmora Kast', bpm: 122 });
  });

  it('guesses the columns by content when there is no header', () => {
    const table = parseCsv(fixture('no-header.csv'));
    expect(table.hasHeader).toBe(false);
    expect(table.headers).toEqual(['Column 1', 'Column 2', 'Column 3', 'Column 4', 'Column 5']);
    const mapping = guessCsvMapping(table);
    expect(mapping).toMatchObject({ artist: 0, title: 1, bpm: 2, key: 3, energy: 4 });
    expect(importCsv(table, mapping).tracks).toHaveLength(5);
  });

  it('keeps going past malformed rows and reports them', () => {
    const table = parseCsv(fixture('malformed.csv'));
    const parsed = importCsv(table, guessCsvMapping(table));
    expect(titles(parsed)).toEqual(['Glass Harbour', 'Slow Orbit', 'Brass Meridian']);
    expect(parsed.tracks[2]?.bpm).toBeUndefined();
    expect(parsed.unreadableRows).toEqual([
      { row: 3, reason: 'Quote is never closed' },
      { row: 5, reason: 'Row without a title' },
    ]);
  });

  it('rejects files without columns', () => {
    expect(() => parseCsv('just one line of words')).toThrow(/No columns/);
    expect(() => parseCsv('\n\n')).toThrow(/empty/);
  });

  it('recognises a header that contains a synonym alongside other text', () => {
    const table = parseCsv(
      'Track,Artiest(en),Tempo (BPM),Energie Level\nGlass Harbour,Velmora Kast,122,5\n',
    );
    expect(guessCsvMapping(table)).toMatchObject({ title: 0, artist: 1, bpm: 2, energy: 3 });
  });

  it('guesses the artist column by content even when the title came from the header', () => {
    const table = parseCsv('Title,Column 2\nGlass Harbour,Velmora Kast\nSlow Orbit,Tessa Quill\n');
    const mapping = guessCsvMapping(table);
    expect(mapping.title).toBe(0);
    expect(mapping.artist).toBe(1);
  });

  it('prefers an exact "Key" header over a later "Key Lock" column', () => {
    const table = parseCsv('Title,Artist,Key,Key Lock\nGlass Harbour,Velmora Kast,8A,Off\n');
    expect(guessCsvMapping(table).key).toBe(2);
  });

  it('prefers an exact "Title" header over a later "Track ID" column', () => {
    const table = parseCsv('Track ID,Title,Artist\n1,Glass Harbour,Velmora Kast\n');
    expect(guessCsvMapping(table).title).toBe(1);
  });

  it('does not read "Date Added" as a year', () => {
    const table = parseCsv('Title,Artist,Date Added\nGlass Harbour,Velmora Kast,2026-01-02\n');
    expect(guessCsvMapping(table).year).toBeNull();
  });

  it('flags a bare "M" key as ambiguous only when the whole column is upper case', () => {
    const upper = parseCsv('Title,Key\nOne,AM\nTwo,EBM\n');
    const upperParsed = importCsv(upper, guessCsvMapping(upper));
    expect(upperParsed.tracks.map((t) => t.ambiguousKey)).toEqual([true, true]);

    const mixed = parseCsv('Title,Key\nOne,AM\nTwo,F#m\n');
    const mixedParsed = importCsv(mixed, guessCsvMapping(mixed));
    expect(mixedParsed.tracks.map((t) => t.ambiguousKey)).toEqual([undefined, undefined]);
  });
});

describe('Discogs collection CSV', () => {
  const parsed = importText(fixture('discogs.csv'));

  it('imports each release as one item, without key and BPM', () => {
    expect(parsed.format).toBe('discogs-csv');
    expect(parsed.tracks).toHaveLength(4);
    expect(parsed.tracks[0]).toEqual({
      title: 'Tidewater Notes',
      artist: 'Velmora Kast',
      rating: 4,
      label: 'Quiet Pylon',
      catalogNumber: 'QP 012',
      year: 2021,
      source: { format: 'discogs-csv', discogsId: '90000001' },
      vinyl: { rpm: 33, format: '12"', releaseId: '90000001' },
      tags: ['House'],
    });
  });

  it('cleans artist numbering, double labels and multi-line notes', () => {
    expect(parsed.tracks[1]).toEqual({
      title: 'Salt Line',
      artist: 'Corvin Daal',
      label: 'Sandbar Audio',
      catalogNumber: 'SBA 7',
      year: 2019,
      source: { format: 'discogs-csv', discogsId: '90000002' },
      vinyl: { rpm: 45, format: '7"', releaseId: '90000002' },
      tags: [],
    });
    expect(parsed.tracks[2]).toMatchObject({ title: 'Harbour Lights Volume 3', vinyl: { format: 'LP' } });
    expect(parsed.tracks[2]?.year).toBeUndefined();
  });

  it('does not mark a CD as vinyl', () => {
    expect(parsed.tracks[3]?.vinyl).toBeUndefined();
  });

  it('gives each release its own id, ready for several tracks to share one record', () => {
    const ids = parsed.tracks.map((t) => t.vinyl?.releaseId);
    expect(ids).toEqual(['90000001', '90000002', '90000003', undefined]);
  });

  it('keeps going past malformed rows and reports them', () => {
    const bad = importText(fixture('discogs-malformed.csv'));
    expect(titles(bad)).toEqual(['Tidewater Notes']);
    expect(bad.unreadableRows).toEqual([
      { row: 3, reason: 'Release without a title' },
      { row: 4, reason: 'Release without a title' },
      { row: 5, reason: 'Quote is never closed' },
    ]);
  });
});

describe('M3U and M3U8', () => {
  it('reads extended playlists', () => {
    const parsed = importText(fixture('playlist.m3u8'));
    expect(parsed.tracks).toEqual([
      { title: 'Glass Harbour', artist: 'Velmora Kast', durationSec: 372, source: { format: 'm3u', path: '/Users/demo/Music/Velmora Kast - Glass Harbour.mp3' }, tags: [] },
      { title: 'Paper Lanterns - Dub Mix', artist: 'Odrin Vale', durationSec: 415, source: { format: 'm3u', path: '/Users/demo/Music/02.mp3' }, tags: [] },
      { title: 'Just A Title', artist: '', source: { format: 'm3u', path: '/Users/demo/Music/03.mp3' }, tags: [] },
      { title: 'Slow Orbit', artist: 'Tessa Quill', durationSec: 301, source: { format: 'm3u', path: 'https://example.invalid/stream/slow%20orbit.mp3' }, tags: [] },
    ]);
  });

  it('reads plain playlists from the file names', () => {
    const parsed = importText(fixture('playlist-plain.m3u'));
    expect(parsed.tracks.map((t) => [t.artist, t.title])).toEqual([
      ['Juno Farrow', 'Brass Meridian'],
      ['', 'Night Ferry'],
      ['Halden Moor', 'Kelp'],
    ]);
  });

  it('decodes legacy Windows text in plain .m3u files', () => {
    const bytes = new Uint8Array([...'C:\\Music\\Ren'].map((c) => c.charCodeAt(0)).concat([0xe9], [...' - Caf'].map((c) => c.charCodeAt(0)), [0xe9], [...'.mp3'].map((c) => c.charCodeAt(0))));
    const parsed = importText(decodeFile(bytes));
    expect(parsed.tracks[0]).toMatchObject({ artist: 'Ren\u00e9', title: 'Caf\u00e9' });
  });

  it('keeps going past malformed entries and reports them', () => {
    const parsed = importText(fixture('malformed.m3u'));
    expect(parsed.tracks.map((t) => [t.artist, t.title])).toEqual([
      ['Velmora Kast', 'Glass Harbour'],
      ['Odrin Vale', 'Paper Lanterns'],
    ]);
    expect(parsed.unreadableRows).toEqual([
      { row: 2, reason: 'Unreadable #EXTINF line' },
      { row: 7, reason: 'Entry without a title' },
    ]);
  });

  it('rejects an empty playlist', () => {
    expect(() => importText(fixture('empty.m3u'))).toThrow(/empty/);
  });
});

describe('import report', () => {
  it('counts totals, missing data, unreadable rows and duplicates', () => {
    const table = parseCsv(fixture('library.csv'));
    const library = buildLibrary(importCsv(table, guessCsvMapping(table)), { name: 'Test', id: 'lib', now: new Date('2026-01-02T03:04:05Z') });
    expect(library).toMatchObject({ id: 'lib', name: 'Test', importedAt: '2026-01-02T03:04:05.000Z' });
    const ids = library.tracks.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(library.report).toEqual({
      format: 'csv',
      total: 7,
      withoutKey: 2,
      withoutBpm: 1,
      unreadableKeys: 1,
      ambiguousKeys: 0,
      likelyHalfBpm: [],
      likelyDoubleBpm: [],
      duplicates: [[ids[0], ids[6]]],
      unreadableRows: [{ row: 8, reason: 'Row without a title' }],
    });
    expect(library.tracks[0]?.flags).toEqual(['duplicate']);
    expect(library.tracks[3]?.flags).toEqual(['missing-key']);
    expect(library.tracks[4]?.flags).toEqual(['missing-bpm']);
    expect(library.tracks[5]?.flags).toEqual(['missing-key', 'unreadable-key']);
  });

  it('flags likely half and double BPM against the genre', () => {
    const rows = ['Title,Artist,BPM,Genre'];
    for (let i = 0; i < 10; i++) rows.push(`House ${i},A${i},${122 + i},House`);
    for (let i = 0; i < 10; i++) rows.push(`Roller ${i},B${i},${170 + i},Drum & Bass`);
    rows.push('Halved,C,87,Drum & Bass', 'Doubled,D,250,House', 'Slow Jam,E,95,Soul');
    const table = parseCsv(rows.join('\n'));
    const library = buildLibrary(importCsv(table, guessCsvMapping(table)), { name: 'Test' });
    const title = (id: string): string | undefined => library.tracks.find((t) => t.id === id)?.title;
    expect(library.report.likelyHalfBpm.map(title)).toEqual(['Halved']);
    expect(library.report.likelyDoubleBpm.map(title)).toEqual(['Doubled']);
    expect(library.tracks.find((t) => t.title === 'Halved')?.flags).toContain('bpm-maybe-half');
    expect(library.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('does not guess about tempo in a small library', () => {
    const library = buildLibrary(importText(fixture('rekordbox.xml')), { name: 'Small' });
    expect(library.report.likelyHalfBpm).toEqual([]);
    expect(library.report).toMatchObject({ format: 'rekordbox-xml', total: 5, withoutKey: 2, withoutBpm: 1, unreadableKeys: 1 });
  });
});
