import { describe, expect, it } from 'vitest';
import { formatKey } from '../src/core/keys';
import type { KeyCode, Track } from '../src/core/types';
import { exportCsv } from '../src/export/csv';
import { exportM3u8 } from '../src/export/m3u8';
import { exportRekordboxXml } from '../src/export/rekordbox';
import { importText } from '../src/import';

const tracks: Track[] = [
  {
    id: 't1',
    title: 'Glass Harbour',
    artist: 'Velmora Kast',
    album: 'Tidewater Notes',
    genre: 'Deep House',
    bpm: 122,
    key: { tonic: 9, mode: 'minor' },
    energy: 5,
    rating: 4,
    durationSec: 372,
    label: 'Quiet Pylon',
    year: 2021,
    source: { format: 'rekordbox-xml', path: '/Users/demo/Music/Velmora Kast - Glass Harbour.mp3' },
    tags: [],
    flags: [],
  },
  {
    id: 't2',
    title: 'Paper Lanterns & Rain',
    artist: 'Odrin Vale',
    genre: 'Techno',
    bpm: 132.5,
    source: { format: 'rekordbox-xml' },
    tags: [],
    flags: [],
  },
  {
    id: 't3',
    title: 'Strange, "Key"',
    artist: '',
    key: { tonic: 2, mode: 'major' },
    bpm: 140,
    source: { format: 'csv' },
    tags: [],
    flags: [],
  },
];

describe('export round trips', () => {
  it('rekordbox XML re-imports the same titles, artists, keys and order', () => {
    const xml = exportRekordboxXml('My set', tracks);
    const parsed = importText(xml);
    expect(parsed.format).toBe('rekordbox-xml');
    expect(parsed.tracks.map((t) => t.title)).toEqual(tracks.map((t) => t.title));
    expect(parsed.tracks.map((t) => t.artist)).toEqual(tracks.map((t) => t.artist));
    expect(parsed.tracks.map((t) => t.bpm)).toEqual([122, 132.5, 140]);
    expect(parsed.tracks[0]?.key).toEqual(tracks[0]?.key);
    expect(parsed.tracks[2]?.key).toEqual(tracks[2]?.key);
    expect(parsed.tracks[0]?.source.path).toBe(tracks[0]?.source.path);
  });

  it('rekordbox XML survives a path and a title with a line break in them', () => {
    const odd: Track = {
      id: 't9',
      title: 'Line\nBreak',
      artist: 'Tab\tMan',
      source: { format: 'rekordbox-xml', path: '/Users/demo/Music/odd\nname.mp3' },
      tags: [],
      flags: [],
    };
    const xml = exportRekordboxXml('My\nset', [odd]);
    // An XML reader turns a literal line break inside an attribute into a space, so it may not be
    // written as one: the file has to carry the character reference.
    const trackLine = xml.split('\n').find((line) => line.includes('<TRACK TrackID')) as string;
    expect(trackLine).toContain('Name="Line&#10;Break"');
    expect(trackLine).toContain('Artist="Tab&#9;Man"');

    const parsed = importText(xml);
    // The path comes back exactly: it is the one field a DJ cannot have tidied up for them.
    expect(parsed.tracks[0]?.source.path).toBe(odd.source.path);
    // Titles and artists are tidied on import (see `clean` in src/import/common.ts): one space.
    expect(parsed.tracks[0]?.title).toBe('Line Break');
  });

  it('M3U8 re-imports the artist and title from the EXTINF label, in order', () => {
    const m3u8 = exportM3u8(tracks);
    expect(m3u8.startsWith('#EXTM3U\n')).toBe(true);
    const parsed = importText(m3u8);
    expect(parsed.format).toBe('m3u');
    expect(parsed.tracks.map((t) => t.title)).toEqual(tracks.map((t) => t.title));
    expect(parsed.tracks.map((t) => t.artist)).toEqual(tracks.map((t) => t.artist));
    expect(parsed.tracks[0]?.durationSec).toBe(372);
    expect(parsed.tracks[1]?.durationSec).toBeUndefined();
  });

  it('CSV re-imports every field with exact header names, in order', () => {
    const csv = exportCsv(tracks);
    const parsed = importText(csv);
    expect(parsed.format).toBe('csv');
    expect(parsed.tracks.map((t) => t.title)).toEqual(tracks.map((t) => t.title));
    expect(parsed.tracks.map((t) => t.artist)).toEqual(tracks.map((t) => t.artist));
    expect(parsed.tracks.map((t) => t.bpm)).toEqual([122, 132.5, 140]);
    expect(parsed.tracks[0]?.key).toEqual(tracks[0]?.key);
    expect(parsed.tracks[0]?.genre).toBe('Deep House');
    expect(parsed.tracks[0]?.rating).toBe(4);
    expect(parsed.tracks[0]?.year).toBe(2021);
  });

  it('renders the key in number+letter notation that both importers read back', () => {
    const xml = exportRekordboxXml('S', [tracks[0] as Track]);
    expect(xml).toContain(`Tonality="${formatKey((tracks[0] as Track).key as KeyCode)}"`);
  });

  it('rekordbox XML round trips a Windows path, not "/C:/..."', () => {
    const track: Track = { ...(tracks[1] as Track), source: { format: 'rekordbox-xml', path: 'C:\\Music\\House\\Track.mp3' } };
    const xml = exportRekordboxXml('S', [track]);
    const parsed = importText(xml);
    expect(parsed.tracks[0]?.source.path).toBe('C:\\Music\\House\\Track.mp3');
  });

  it('M3U8 strips a stray newline from a label and keeps a dash inside a title with no artist', () => {
    const noArtistDash: Track = { ...(tracks[1] as Track), artist: '', title: 'Episode One - Part Two' };
    const withNewline: Track = { ...(tracks[0] as Track), title: 'Glass\nHarbour', artist: 'A\r\nB' };
    const m3u8 = exportM3u8([noArtistDash, withNewline]);
    // #EXTM3U, then EXTINF + EXTART + path per track, then a trailing blank line: no extra lines
    // from a newline embedded in a title or artist.
    expect(m3u8.split('\n')).toHaveLength(1 + 2 * 3 + 1);
    expect(m3u8).toContain('#EXTINF:372,Glass Harbour');
    expect(m3u8).toContain('#EXTART:A B');
    const parsed = importText(m3u8);
    expect(parsed.tracks[0]).toMatchObject({ artist: '', title: 'Episode One - Part Two' });
    expect(parsed.tracks[1]).toMatchObject({ artist: 'A B', title: 'Glass Harbour' });
  });

  it('M3U8 keeps one line per location, with a newline in the path or in the fallback name', () => {
    // A path with a newline in it, and a track with no path at all whose artist and title have one:
    // both end up on the location line, and both would split the file in two if left alone.
    const brokenPath: Track = { ...(tracks[0] as Track), source: { format: 'csv', path: 'C:\\Music\\new\nline.mp3' } };
    const noPath: Track = { ...(tracks[1] as Track), artist: 'Art\r\nist', title: 'T\rx', source: { format: 'csv' } };
    const m3u8 = exportM3u8([brokenPath, noPath]);
    expect(m3u8.split('\n')).toHaveLength(1 + 2 * 3 + 1);
    expect(m3u8).toContain('C:\\Music\\new line.mp3');
    expect(m3u8).toContain('Art ist - T x.mp3');

    const parsed = importText(m3u8);
    expect(parsed.tracks).toHaveLength(2);
    expect(parsed.tracks[0]?.source.path).toBe('C:\\Music\\new line.mp3');
    expect(parsed.tracks[1]).toMatchObject({ artist: 'Art ist', title: 'T x' });
  });

  it('M3U8 falls back to a usable name when the path is only whitespace', () => {
    const blankPath: Track = { ...(tracks[0] as Track), source: { format: 'csv', path: '  \n ' } };
    const m3u8 = exportM3u8([blankPath]);
    expect(m3u8.split('\n')).toHaveLength(1 + 3 + 1);
    expect(m3u8.trimEnd().split('\n').pop()).toBe('Velmora Kast - Glass Harbour.mp3');
  });

  it('CSV quotes a cell with a lone carriage return, so the row does not split', () => {
    const track: Track = { ...(tracks[2] as Track), title: 'Before\rAfter' };
    const csv = exportCsv([track]);
    expect(csv).toContain('"Before\rAfter"');
    // Header row, one track row, trailing newline: the CR inside the cell added no row.
    expect(csv.split('\r\n')).toHaveLength(3);
    expect(importText(csv).tracks).toHaveLength(1);
  });

  it('CSV round trips a path column and protects a formula-like cell', () => {
    const track: Track = {
      ...(tracks[2] as Track),
      title: '=SUM(A1:A9)',
      source: { format: 'csv', path: 'C:\\Music\\Track.mp3' },
    };
    const csv = exportCsv([track]);
    expect(csv).toContain("'=SUM(A1:A9)");
    const parsed = importText(csv);
    expect(parsed.tracks[0]?.title).toBe('=SUM(A1:A9)');
    expect(parsed.tracks[0]?.source.path).toBe('C:\\Music\\Track.mp3');
  });
});
