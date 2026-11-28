import type { KeyCode, Library, VinylFormat } from '../core/types';
import { VINYL_FORMATS } from '../core/vinyl';
import type { DraftTrack } from '../import/common';
import { buildLibrary } from '../import/report';

/**
 * The demo library. Everything in it is invented: artists come from syllables, titles from word
 * pairs. The same seed always gives the same library, so tests and screenshots are stable.
 */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Genre {
  name: string;
  /** Share of the library. */
  weight: number;
  bpm: [number, number];
  energy: [number, number];
}

const GENRES: Genre[] = [
  { name: 'House', weight: 16, bpm: [121, 128], energy: [4, 7] },
  { name: 'Deep House', weight: 12, bpm: [117, 124], energy: [3, 6] },
  { name: 'Tech House', weight: 12, bpm: [124, 130], energy: [5, 8] },
  { name: 'Techno', weight: 13, bpm: [128, 140], energy: [6, 10] },
  { name: 'Melodic Techno', weight: 8, bpm: [120, 126], energy: [4, 8] },
  { name: 'Disco', weight: 7, bpm: [108, 122], energy: [4, 7] },
  { name: 'Drum & Bass', weight: 9, bpm: [170, 176], energy: [6, 10] },
  { name: 'Dubstep', weight: 5, bpm: [138, 142], energy: [5, 9] },
  { name: 'UK Garage', weight: 5, bpm: [128, 136], energy: [5, 8] },
  { name: 'Trance', weight: 4, bpm: [134, 140], energy: [6, 9] },
  { name: 'Hip Hop', weight: 5, bpm: [84, 100], energy: [3, 7] },
  { name: 'Downtempo', weight: 4, bpm: [80, 110], energy: [1, 4] },
];

/** Dance music leans minor, and towards a handful of keys. Weights per tonic, C first. */
const MINOR_WEIGHTS = [8, 5, 8, 4, 9, 9, 6, 9, 5, 12, 4, 6];
const MAJOR_WEIGHTS = [9, 4, 7, 5, 6, 8, 3, 9, 5, 7, 5, 3];
const MINOR_SHARE = 0.68;

const ONSETS = ['v', 'k', 'm', 't', 'd', 's', 'l', 'r', 'n', 'h', 'j', 'b', 'z', 'f', 'g', 'p', 'w', 'br', 'tr', 'st'];
const VOWELS = ['a', 'a', 'e', 'e', 'i', 'o', 'o', 'u', 'ia', 'ei'];
const CODAS = ['', '', '', 'n', 'l', 'r', 's', 'x', 'k', 'nd', 'st', 'm', 'rn'];

const TITLE_FIRST = [
  'Glass', 'Copper', 'Paper', 'Salt', 'Tin', 'Brass', 'Velvet', 'Hollow', 'Amber', 'Static', 'Lunar', 'Marble', 'Quiet',
  'Neon', 'Dusty', 'Liquid', 'Paler', 'Distant', 'Woven', 'Feral', 'Tidal', 'Mossy', 'Gilded', 'Sunken', 'Borrowed',
  'Folded', 'Low', 'Northern', 'Second', 'Slower', 'Humid', 'Chalk', 'Cobalt', 'Ochre', 'Iron', 'Cedar', 'Wired',
];
const TITLE_SECOND = [
  'Harbour', 'Thread', 'Lanterns', 'Line', 'Sky', 'Meridian', 'Ferry', 'Orbit', 'Motel', 'Arcade', 'Atlas', 'Canal',
  'Signal', 'Stairwell', 'Pylon', 'Greenhouse', 'Mirage', 'Kiosk', 'Tramline', 'Pavilion', 'Undertow', 'Postcard',
  'Carousel', 'Lighthouse', 'Daybreak', 'Rooftops', 'Engine', 'Monsoon', 'Balcony', 'Machinery', 'Weather', 'Compass',
  'Paradox', 'Sirens', 'Embers', 'Tunnels', 'Gardens', 'Echoes', 'Chapter', 'Reservoir',
];
const TITLE_SUFFIX = ['', '', '', '', '', ' (Extended Mix)', ' (Dub)', ' (Club Mix)', ' (Instrumental)', ' (Edit)', ' Part Two'];
const LABEL_SECOND = ['Audio', 'Records', 'Recordings', 'Editions', 'Works', 'Sound'];

/** About 300 tracks is the standard demo; pass 10000 to test at scale. */
export function generateDemoLibrary(count = 300, seed = 20260601): Library {
  const random = mulberry32(seed);
  const int = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  const weighted = (weights: readonly number[]): number => {
    let roll = random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i] as number;
      if (roll < 0) return i;
    }
    return weights.length - 1;
  };
  const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
  const word = (syllables: number): string => {
    let out = '';
    for (let i = 0; i < syllables; i++) out += pick(ONSETS) + pick(VOWELS) + (i === syllables - 1 ? pick(CODAS) : '');
    return capital(out);
  };

  const artistCount = Math.max(12, Math.round(count / 6));
  const artists = Array.from({ length: artistCount }, () => `${word(2)} ${word(int(1, 2))}`);
  const labels = Array.from({ length: Math.max(6, Math.round(count / 25)) }, () => `${word(2)} ${pick(LABEL_SECOND)}`);
  // An artist mostly stays in one or two genres.
  const genreWeights = GENRES.map((g) => g.weight);
  const artistGenres = artists.map(() => [weighted(genreWeights), weighted(genreWeights)]);

  const seen = new Set<string>();
  // A record played on vinyl, for grouping several demo tracks under one release.
  const releases: { id: string; format: VinylFormat }[] = [];
  const drafts: DraftTrack[] = [];
  while (drafts.length < count) {
    const artistIndex = int(0, artists.length - 1);
    const artist = artists[artistIndex] as string;
    let title = `${pick(TITLE_FIRST)} ${pick(TITLE_SECOND)}${pick(TITLE_SUFFIX)}`;
    if (seen.has(`${artist}|${title}`)) title = `${pick(TITLE_FIRST)} ${pick(TITLE_SECOND)} ${int(2, 99)}`;
    if (seen.has(`${artist}|${title}`)) continue;
    seen.add(`${artist}|${title}`);

    const genre = GENRES[random() < 0.85 ? (pick(artistGenres[artistIndex] as number[]) as number) : weighted(genreWeights)] as Genre;
    const mode: KeyCode['mode'] = random() < MINOR_SHARE ? 'minor' : 'major';
    const key: KeyCode = { tonic: weighted(mode === 'minor' ? MINOR_WEIGHTS : MAJOR_WEIGHTS), mode };
    let bpm = int(genre.bpm[0], genre.bpm[1]);
    // Like a real library: some drum & bass is analysed at half tempo.
    if (genre.name === 'Drum & Bass' && random() < 0.08) bpm = Math.round(bpm / 2);

    const draft: DraftTrack = {
      title,
      artist,
      genre: genre.name,
      durationSec: int(180, 460),
      label: pick(labels),
      year: int(1996, 2026),
      source: { format: 'demo' },
      tags: [],
    };
    // A real library has gaps too.
    if (random() >= 0.03) draft.key = key;
    if (random() >= 0.02) draft.bpm = bpm;
    if (random() >= 0.1) draft.energy = int(genre.energy[0], genre.energy[1]);
    if (random() < 0.6) draft.rating = int(1, 5);
    if (random() < 0.12) {
      // Reuse an existing record sometimes, so the library has records with several tracks on them.
      const reuse = releases.length > 0 && random() < 0.5 ? pick(releases) : null;
      const release = reuse ?? { id: `demo-release-${releases.length + 1}`, format: pick(VINYL_FORMATS) };
      if (!reuse) releases.push(release);
      draft.vinyl = {
        side: pick(['A', 'B']),
        position: String(int(1, 3)),
        rpm: random() < 0.7 ? 33 : 45,
        format: release.format,
        releaseId: release.id,
      };
    }
    drafts.push(draft);
  }

  // Two copies, so the report has duplicates to show.
  for (const index of [3, 17]) {
    const original = drafts[index];
    if (original && drafts.length > 20) drafts[drafts.length - 1 - index] = { ...original };
  }

  return buildLibrary(
    { format: 'demo', tracks: drafts, unreadableRows: [] },
    { name: 'Demo library', id: `demo-${count}`, now: new Date('2026-06-01T12:00:00Z') },
  );
}
