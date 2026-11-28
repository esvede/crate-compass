import { describe, expect, it } from 'vitest';
import type { DraftTrack } from '../src/import/common';
import { buildLibrary } from '../src/import/report';

function draft(overrides: Partial<DraftTrack> & { title: string; artist: string }): DraftTrack {
  return { tags: [], source: { format: 'csv' as const }, ...overrides };
}

describe('buildLibrary track ids', () => {
  it('derives the id from the file path when one is present', () => {
    const library = buildLibrary(
      { format: 'csv', tracks: [draft({ title: 'A', artist: 'X', source: { format: 'csv', path: 'C:/music/a.mp3' } })], unreadableRows: [] },
      { name: 'L' },
    );
    expect(library.tracks[0]?.id).toBe('path:C:/music/a.mp3');
  });

  it('derives the same id from normalised artist, title and duration across two imports with no path', () => {
    const first = buildLibrary(
      { format: 'csv', tracks: [draft({ title: 'Glass Harbour', artist: 'Velmora Kast', durationSec: 372 })], unreadableRows: [] },
      { name: 'L1' },
    );
    const second = buildLibrary(
      { format: 'csv', tracks: [draft({ title: 'GLASS HARBOUR', artist: 'velmora kast', durationSec: 372 })], unreadableRows: [] },
      { name: 'L2' },
    );
    expect(second.tracks[0]?.id).toBe(first.tracks[0]?.id);
    expect(first.tracks[0]?.id).not.toMatch(/^t\d+$/);
  });

  it('keeps ids unique even when two tracks share artist, title and duration', () => {
    const makeDraft = (): DraftTrack => draft({ title: 'Same', artist: 'Same Artist', durationSec: 200 });
    const library = buildLibrary({ format: 'csv', tracks: [makeDraft(), makeDraft()], unreadableRows: [] }, { name: 'L' });
    const ids = library.tracks.map((t) => t.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('does not let a reimport of a different, smaller library reuse another library track id', () => {
    const big = buildLibrary(
      { format: 'csv', tracks: Array.from({ length: 12 }, (_, i) => draft({ title: `Track ${i}`, artist: `Artist ${i}` })), unreadableRows: [] },
      { name: 'Big' },
    );
    const small = buildLibrary(
      { format: 'csv', tracks: Array.from({ length: 3 }, (_, i) => draft({ title: `Other ${i}`, artist: `Other Artist ${i}` })), unreadableRows: [] },
      { name: 'Small' },
    );
    const bigIds = new Set(big.tracks.map((t) => t.id));
    expect(small.tracks.some((t) => bigIds.has(t.id))).toBe(false);
  });
});
