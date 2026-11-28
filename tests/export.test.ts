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
