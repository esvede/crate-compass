import { describe, expect, it } from 'vitest';
import { findRoutes } from '../src/core/route';
import type { Track } from '../src/core/types';
import { generateDemoLibrary } from '../src/demo/generate';
import type { DraftTrack } from '../src/import/common';
import { buildLibrary } from '../src/import/report';

function manyTracks(count: number): DraftTrack[] {
  const genres = ['House', 'Techno', 'Trance', 'Drum & Bass', 'Downtempo'];
  return Array.from({ length: count }, (_, i) => ({
    title: `Track ${i}`,
    artist: `Artist ${i % 500}`,
    genre: genres[i % genres.length] as string,
    bpm: 110 + (i % 40),
    key: { tonic: i % 12, mode: i % 2 === 0 ? 'minor' : 'major' },
    source: { format: 'demo' as const },
    tags: [],
  }));
}

describe('buildLibrary performance', () => {
  it('builds the report for 10,000 tracks well under a second', () => {
    const drafts = manyTracks(10000);
    const start = performance.now();
    const library = buildLibrary({ format: 'demo', tracks: drafts, unreadableRows: [] }, { name: 'Bench' });
    const elapsed = performance.now() - start;
    expect(library.tracks).toHaveLength(10000);
    // The genre median used to be recomputed per track (quadratic): 10,000 tracks took 6 seconds,
    // 50,000 took 137 seconds. Computed once per genre, this stays well under a second.
    expect(elapsed).toBeLessThan(1000);
  });
});

describe('findRoutes performance', () => {
  it('searches a bridge over 10,000 tracks well under 300ms', () => {
    const library = generateDemoLibrary(10000);
    const withKey = library.tracks.filter((t) => t.key && t.bpm !== undefined);
    const start = withKey[0] as Track;
    const end = withKey[withKey.length - 1] as Track;
    // The fastest of three: the test files run side by side on the same cores, so a single timing
    // measures the machine's load as much as the search. Noise only ever adds time, so the quickest
    // run is the honest cost of the search itself.
    const runs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const begin = performance.now();
      findRoutes(start, end, 6, library.tracks);
      runs.push(performance.now() - begin);
    }
    const elapsed = Math.min(...runs);
    // Used to be 5.2 seconds: a beam search that scanned the whole library at every step.
    expect(elapsed, `runs: ${runs.map((r) => Math.round(r)).join(', ')} ms`).toBeLessThan(300);
  });
});
