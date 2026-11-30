import { describe, expect, it } from 'vitest';
import { keyFromWheel } from '../src/core/keys';
import {
  ALL_KIND_IDS,
  ALL_PER_PILE,
  buildPiles,
  isInTempo,
  isSampleTrack,
  JUMP_KINDS,
  jumpKind,
  tempoFit,
} from '../src/core/dig';
import type { DigOptions } from '../src/core/dig';
import type { Track } from '../src/core/types';

function track(id: string, wheel: number | null, mode: 'minor' | 'major', bpm?: number, extra: Partial<Track> = {}): Track {
  return {
    id,
    title: `Track ${id}`,
    artist: `Artist ${id}`,
    ...(wheel === null ? {} : { key: keyFromWheel(wheel, mode) }),
    ...(bpm === undefined ? {} : { bpm }),
    source: { format: 'csv' },
    tags: [],
    flags: [],
    ...extra,
  };
}

const options = (over: Partial<DigOptions> = {}): DigOptions => ({
  kinds: ALL_KIND_IDS,
  range: 10,
  maxPerPile: 10,
  tempoFilter: 'all',
  ...over,
});

describe('the five jumps', () => {
  it('lands where the wheel says, from 8A (A minor)', () => {
    const from = keyFromWheel(8, 'minor');
    expect(jumpKind('same').target(from)).toEqual(keyFromWheel(8, 'minor'));
    expect(jumpKind('up').target(from)).toEqual(keyFromWheel(9, 'minor'));
    expect(jumpKind('boost').target(from)).toEqual(keyFromWheel(10, 'minor'));
    expect(jumpKind('relative').target(from)).toEqual(keyFromWheel(8, 'major'));
    expect(jumpKind('down').target(from)).toEqual(keyFromWheel(7, 'minor'));
  });

  it('stands in the order of the columns: down, same, up, boost, relative', () => {
    expect(JUMP_KINDS.map((k) => k.id)).toEqual(['down', 'same', 'up', 'boost', 'relative']);
    expect(buildPiles(track('o', 8, 'minor', 128), [], options()).map((p) => p.kind.id)).toEqual(['down', 'same', 'up', 'boost', 'relative']);
  });

  it('wraps around the wheel at 12 and at 1', () => {
    expect(jumpKind('up').target(keyFromWheel(12, 'major'))).toEqual(keyFromWheel(1, 'major'));
    expect(jumpKind('down').target(keyFromWheel(1, 'major'))).toEqual(keyFromWheel(12, 'major'));
  });

  it('says what each jump does in one sentence', () => {
    for (const kind of JUMP_KINDS) {
      expect(kind.why(keyFromWheel(8, 'minor')).length).toBeGreaterThan(20);
    }
  });
});

describe('tempo fit, in pitch on the fader', () => {
  it('is the pitch the next track needs, in tempo while the fader reaches it', () => {
    // 128 / 130 - 1 = -1.54%; 128 / 150 - 1 = -14.67%.
    expect(tempoFit(128, 130, 10)).toEqual({ pitch: -1.5, mode: 'in' });
    expect(tempoFit(128, 150, 10)).toEqual({ pitch: -14.7, mode: 'out' });
    expect(tempoFit(128, 150, 16)).toEqual({ pitch: -14.7, mode: 'in' });
    expect(tempoFit(128, 128, 6)).toEqual({ pitch: 0, mode: 'in' });
  });

  it('reads a half or double tempo as a fit', () => {
    expect(tempoFit(140, 70, 6)).toEqual({ pitch: 0, mode: 'half' });
    expect(tempoFit(70, 140, 6)).toEqual({ pitch: 0, mode: 'double' });
    expect(tempoFit(140, 68, 6)).toEqual({ pitch: 2.9, mode: 'half' });
  });

  it('takes nearly anything on a wide fader', () => {
    expect(tempoFit(90, 175, 100).mode).not.toBe('out');
  });

  it('knows nothing when a BPM is missing', () => {
    expect(tempoFit(128, undefined, 6)).toEqual({ pitch: null, mode: 'unknown' });
  });
});

describe('samples and one-shots', () => {
  it('spots a one-shot by name, by sampler folder and by length', () => {
    expect(isSampleTrack(track('a', null, 'minor', undefined, { title: 'SNARE9' }))).toBe(true);
    expect(isSampleTrack(track('b', null, 'minor', 140, { title: 'Pad hit', durationSec: 4 }))).toBe(true);
    expect(
      isSampleTrack(track('c', null, 'minor', 140, { title: 'Riser', durationSec: 200, source: { format: 'rekordbox-xml', path: 'D:/Audio/Sampler/riser.wav' } })),
    ).toBe(true);
  });

  it('never calls a track with a key a sample', () => {
    expect(isSampleTrack(track('d', 8, 'minor', undefined, { title: 'CLAP', durationSec: 2 }))).toBe(false);
  });

  it('leaves a normal track alone', () => {
    expect(isSampleTrack(track('e', null, 'minor', 128, { title: 'Hollow Harbour', durationSec: 320 }))).toBe(false);
  });

  it('does not call a record a sample just because it has no key and no BPM', () => {
    // A Discogs collection or a plain M3U playlist: real music, with neither a key nor a tempo.
    expect(isSampleTrack(track('f', null, 'minor', undefined, { title: 'Tidewater Notes' }))).toBe(false);
    expect(isSampleTrack(track('g', null, 'minor', undefined, { title: 'Night Ferry', durationSec: 372 }))).toBe(false);
  });
});

describe('the piles around one track', () => {
  const current = track('cur', 8, 'minor', 128);
  const library: Track[] = [
    current,
    track('same-in', 8, 'minor', 130),
    track('same-in-2', 8, 'minor', 126),
    track('same-off', 8, 'minor', 151),
    track('up', 9, 'minor', 128),
    track('boost', 10, 'minor', 128),
    track('relative', 8, 'major', 128),
    track('down', 7, 'minor', 128),
    track('unrelated', 3, 'minor', 128),
    track('sample', null, 'minor', undefined, { title: 'CLAP', durationSec: 2 }),
  ];

  it('puts every fitting track in the pile of its jump, and nothing else', () => {
    const piles = buildPiles(current, library, options());
    const counts = Object.fromEntries(piles.map((p) => [p.kind.id, p.all.length]));
    // Counted by hand from the library above: three in the same key, one per other jump.
    expect(counts).toEqual({ same: 3, up: 1, boost: 1, relative: 1, down: 1 });
    expect(piles.flatMap((p) => p.all.map((c) => c.track.id))).not.toContain('unrelated');
    expect(piles.flatMap((p) => p.all.map((c) => c.track.id))).not.toContain('sample');
    expect(piles.flatMap((p) => p.all.map((c) => c.track.id))).not.toContain('cur');
  });

  it('splits each pile into in tempo and off tempo', () => {
    const same = buildPiles(current, library, options()).find((p) => p.kind.id === 'same');
    expect(same?.inTempo.map((c) => c.track.id)).toEqual(['same-in', 'same-in-2']);
    expect(same?.offTempo.map((c) => c.track.id)).toEqual(['same-off']);
  });

  it('shows only the kinds that are switched on', () => {
    const piles = buildPiles(current, library, options({ kinds: ['same', 'relative'] }));
    expect(piles.map((p) => p.kind.id)).toEqual(['same', 'relative']);
  });

  it('caps a column and says how many it left off', () => {
    const piles = buildPiles(current, library, options({ maxPerPile: 2 }));
    const same = piles.find((p) => p.kind.id === 'same');
    expect(same?.shown).toHaveLength(2);
    expect(same?.hidden).toBe(1);
  });

  it('shows them all when the cap is all the way up', () => {
    const same = buildPiles(current, library, options({ maxPerPile: ALL_PER_PILE })).find((p) => p.kind.id === 'same');
    expect(same?.shown).toHaveLength(3);
    expect(same?.hidden).toBe(0);
  });

  it('narrows the table to in tempo or to off tempo', () => {
    const inOnly = buildPiles(current, library, options({ tempoFilter: 'in' })).find((p) => p.kind.id === 'same');
    expect(inOnly?.shown.map((c) => c.track.id)).toEqual(['same-in', 'same-in-2']);
    const offOnly = buildPiles(current, library, options({ tempoFilter: 'off' })).find((p) => p.kind.id === 'same');
    expect(offOnly?.shown.map((c) => c.track.id)).toEqual(['same-off']);
  });

  it('puts the cards in tempo first, then the smallest pitch, and the ones off tempo last', () => {
    const same = buildPiles(current, library, options()).find((p) => p.kind.id === 'same');
    expect(same?.shown.map((c) => c.track.id)).toEqual(['same-in', 'same-in-2', 'same-off']);
    const modes = same?.shown.map((c) => isInTempo(c.tempo));
    expect(modes).toEqual([true, true, false]);
    const pitches = same?.inTempo.map((c) => Math.abs(c.tempo.pitch ?? 999)) ?? [];
    expect(pitches).toEqual([...pitches].sort((a, b) => a - b));
  });

  it('gives every column its key, and empty columns, when the current track has no key', () => {
    const noKey = track('nokey', null, 'minor', 128, { title: 'Untagged', durationSec: 300 });
    const piles = buildPiles(noKey, library, options());
    expect(piles).toHaveLength(5);
    expect(piles.every((p) => p.all.length === 0 && p.key === null)).toBe(true);
  });

  it('has nothing at all before a track is picked', () => {
    expect(buildPiles(null, library, options()).every((p) => p.all.length === 0)).toBe(true);
  });
});
