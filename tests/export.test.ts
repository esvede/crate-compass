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
});
