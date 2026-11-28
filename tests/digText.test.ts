import { describe, expect, it } from 'vitest';
import { keyFromWheel } from '../src/core/keys';
import { keyShiftText, tempoText } from '../src/ui/digText';

describe('the tempo line on a card', () => {
  it('speaks in pitch only, never a BPM difference', () => {
    expect(tempoText({ pitch: 0, mode: 'in' }, 10)).toBe('same tempo');
    expect(tempoText({ pitch: -6.6, mode: 'in' }, 10)).toBe('pitch -6.6%');
    expect(tempoText({ pitch: 2.9, mode: 'half' }, 10)).toBe('half time, pitch +2.9%');
    expect(tempoText({ pitch: 0, mode: 'double' }, 10)).toBe('double time');
    expect(tempoText({ pitch: -14.7, mode: 'out' }, 10)).toBe('beyond ±10%');
    expect(tempoText({ pitch: null, mode: 'unknown' }, 10)).toBe('no BPM');
    for (const text of ['same tempo', 'pitch -6.6%', 'beyond ±10%']) expect(text).not.toMatch(/BPM|off/);
  });
});

describe('where the key goes without key lock', () => {
  const aMinor = keyFromWheel(8, 'minor');

  it('stays quiet while the record keeps its key', () => {
    expect(keyShiftText(aMinor, { pitch: 1, mode: 'in' }, 'number-letter')).toBeNull();
    expect(keyShiftText(aMinor, { pitch: 0, mode: 'in' }, 'number-letter')).toBeNull();
  });

  it('says "between keys" around half a semitone, about 3%', () => {
    expect(keyShiftText(aMinor, { pitch: 3, mode: 'in' }, 'number-letter')).toBe('between keys');
  });

  it('names the key a semitone away, about 6%', () => {
    // A minor up a semitone is B flat minor (3A); down a semitone is G sharp minor (1A).
    expect(keyShiftText(aMinor, { pitch: 6, mode: 'in' }, 'number-letter')).toBe('lands in 3A');
    expect(keyShiftText(aMinor, { pitch: -6.6, mode: 'in' }, 'number-letter')).toBe('lands in 1A');
  });

  it('has nothing to say beyond the fader or without a key or a BPM', () => {
    expect(keyShiftText(aMinor, { pitch: -14.7, mode: 'out' }, 'number-letter')).toBeNull();
    expect(keyShiftText(undefined, { pitch: 6, mode: 'in' }, 'number-letter')).toBeNull();
    expect(keyShiftText(aMinor, { pitch: null, mode: 'unknown' }, 'number-letter')).toBeNull();
  });
});
