import { describe, expect, it } from 'vitest';
import { formatKey, parseKey } from '../src/core/keys';
import { compareBpm, formatPitch, keyAtPitch, pitchForSemitones, PITCH_RANGES, pitchRangeLabel, semitonesAtPitch, tempoFitsRange } from '../src/core/pitch';
import type { KeyCode } from '../src/core/types';

const aMinor = parseKey('Am') as KeyCode;

describe('pitch and key', () => {
  it('is about 6% per semitone', () => {
    expect(pitchForSemitones(1)).toBeCloseTo(5.946, 3);
    expect(pitchForSemitones(-1)).toBeCloseTo(-5.613, 3);
    expect(semitonesAtPitch(5.946)).toBeCloseTo(1, 3);
    expect(semitonesAtPitch(0)).toBe(0);
  });

  it('computes the key a track lands in', () => {
    expect(formatKey(keyAtPitch(aMinor, 6).key, 'musical')).toBe('Bb minor');
    expect(formatKey(keyAtPitch(aMinor, -5.6).key, 'musical')).toBe('G# minor');
    expect(formatKey(keyAtPitch(aMinor, 12.25).key, 'musical')).toBe('B minor');
    expect(formatKey(keyAtPitch(aMinor, 1).key, 'musical')).toBe('A minor');
  });

  it('reports how far off the nearest key the result is', () => {
    expect(keyAtPitch(aMinor, 0).centsOff).toBe(0);
    expect(keyAtPitch(aMinor, 2).centsOff).toBeCloseTo(34.3, 1);
    expect(keyAtPitch(aMinor, 4).centsOff).toBeCloseTo(-32.1, 1);
  });
});

describe('no key lock: the key a record lands in, on the number + letter wheel', () => {
  // A semitone up is a perfect fifth away on the wheel (7 positions, mod 12), not one position: the
  // wheel is ordered by the circle of fifths, not chromatically. So +6% (about +1 semitone) moves the
  // wheel number by +7 mod 12, and -6% (about -1 semitone) moves it by -7 (= +5) mod 12. 8A + 7 = 15,
  // 15 mod 12 = 3, so 8A at +6% becomes 3A; 8A - 7 = 1, so 8A at -6% becomes 1A.
  const TABLE: [string, number, string][] = [
    ['8A', 6, '3A'],
    ['8A', -6, '1A'],
    ['8A', 0, '8A'],
    ['8A', 12, '10A'],
    ['8A', -12, '6A'],
    ['5B', 6, '12B'],
    ['5B', -6, '10B'],
  ];

  it.each(TABLE)('%s at %d%% becomes %s', (input, pitchPercent, expected) => {
    const key = parseKey(input) as KeyCode;
    expect(formatKey(keyAtPitch(key, pitchPercent).key)).toBe(expected);
  });
});

describe('compareBpm', () => {
  it('gives the pitch change for the next track', () => {
    expect(compareBpm(140, 140)).toEqual({ relation: 'same', pitchPercent: 0, compatible: true });
    expect(compareBpm(142, 140)?.pitchPercent).toBeCloseTo(1.43, 2);
    expect(compareBpm(138, 140)?.pitchPercent).toBeCloseTo(-1.43, 2);
  });

  it('uses the pitch range as tolerance', () => {
    expect(compareBpm(128, 118, 6)?.compatible).toBe(false);
    expect(compareBpm(128, 118, 10)?.compatible).toBe(true);
    expect(compareBpm(128, 100, 16)?.compatible).toBe(false);
    expect(compareBpm(128, 100, 100)?.compatible).toBe(true);
    expect(compareBpm(110, 100, 10)?.compatible).toBe(true);
  });

  it('detects half and double time', () => {
    expect(compareBpm(70, 140)?.relation).toBe('double');
    expect(compareBpm(140, 70)?.relation).toBe('half');
    expect(compareBpm(174, 86)?.relation).toBe('half');
  });

  it('returns null when a BPM is missing', () => {
    expect(compareBpm(undefined, 120)).toBeNull();
    expect(compareBpm(120, 0)).toBeNull();
  });
});

describe('formatting', () => {
  it('formats pitch and range', () => {
    expect(formatPitch(3)).toBe('+3%');
    expect(formatPitch(-1.56)).toBe('-1.6%');
    expect(formatPitch(0.01)).toBe('0%');
    expect(pitchRangeLabel(10)).toBe('\u00b110%');
    expect(pitchRangeLabel(100)).toBe('Wide');
  });

  it('offers the plus or minus 8% fader the plan names, in order', () => {
    expect([...PITCH_RANGES]).toEqual([6, 8, 10, 16, 100]);
    expect(pitchRangeLabel(8)).toBe('\u00b18%');
  });
});

describe('tempoFitsRange', () => {
  it('asks only whether the pitch the DJ needs fits on the fader', () => {
    expect(tempoFitsRange(128, 119.5, 6)).toBe(false); // +7.1% needed
    expect(tempoFitsRange(128, 119.5, 8)).toBe(true);
    expect(tempoFitsRange(128, 128, 6)).toBe(true);
  });

  it('counts half and double time as the DJ would', () => {
    expect(tempoFitsRange(128, 250, 6)).toBe(true); // double time, -2.3%
    expect(tempoFitsRange(128, 64, 6)).toBe(true); // half time, 0%
  });

  it('is silent when a tempo is unknown', () => {
    expect(tempoFitsRange(undefined, 128, 6)).toBe(true);
    expect(tempoFitsRange(128, undefined, 6)).toBe(true);
  });
});
