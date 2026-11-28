import { describe, expect, it } from 'vitest';
import { formatKey, parseKey } from '../src/core/keys';
import { compareBpm, formatPitch, keyAtPitch, pitchForSemitones, pitchRangeLabel, semitonesAtPitch } from '../src/core/pitch';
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
});
