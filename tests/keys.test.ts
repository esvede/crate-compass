import { describe, expect, it } from 'vitest';
import { formatKey, keyCode, keyFromTraktorIndex, keyFromWheel, parseKey, parseKeyDetailed, transpose, wheelNumber } from '../src/core/keys';

// input, expected in number + letter notation (null: not a key)
const TABLE: [string, string | null][] = [
  // number + letter
  ['8A', '8A'], ['8B', '8B'], ['08A', '8A'], ['08B', '8B'], ['1A', '1A'], ['12B', '12B'], ['8a', '8A'], ['11b', '11B'],
  [' 5A ', '5A'], ['3 B', '3B'], ['012A', '12A'],
  // Open Key
  ['1m', '8A'], ['1d', '8B'], ['8m', '3A'], ['8d', '3B'], ['12m', '7A'], ['6d', '1B'], ['06m', '1A'], ['10D', '5B'],
  ['5M', '12A'],
  // musical, short
  ['Am', '8A'], ['C', '8B'], ['Em', '9A'], ['G', '9B'], ['F#m', '11A'], ['Gbm', '11A'], ['Bb', '6B'], ['A#', '6B'],
  ['Abm', '1A'], ['G#m', '1A'], ['Db', '3B'], ['C#', '3B'], ['Ebm', '2A'], ['D#m', '2A'], ['B', '1B'], ['Bm', '10A'],
  ['F', '7B'], ['Fm', '4A'], ['Cm', '5A'], ['Dm', '7A'], ['E', '12B'], ['D', '10B'], ['A', '11B'], ['Gm', '6A'],
  // musical, long and mixed case
  ['A minor', '8A'], ['A min', '8A'], ['Amin', '8A'], ['a minor', '8A'], ['A MINOR', '8A'], ['C major', '8B'],
  ['C maj', '8B'], ['Cmaj', '8B'], ['F# minor', '11A'], ['F#min', '11A'], ['Bb major', '6B'], ['Db maj', '3B'],
  ['E flat minor', '2A'], ['A-flat major', '4B'], ['C sharp minor', '12A'], ['G-sharp min', '1A'], ['a-moll', '8A'],
  ['C-Dur', '8B'], ['A mineur', '8A'], ['AM', '11B'], ['bbm', '3A'], ['eb', '5B'],
  // unicode accidentals and German H
  ['F\u266fm', '11A'], ['B\u266d', '6B'], ['E\u266d minor', '2A'], ['H', '1B'], ['Hm', '10A'],
  // not keys
  ['', null], ['   ', null], ['0A', null], ['13A', null], ['13m', null], ['8C', null], ['X', null], ['Am7', null],
  ['unknown', null], ['-', null], ['128', null], ['A minorish', null],
];

describe('parseKey', () => {
  it('covers at least 60 inputs', () => {
    expect(TABLE.length).toBeGreaterThanOrEqual(60);
  });

  it.each(TABLE)('%j -> %s', (input, expected) => {
    const key = parseKey(input);
    expect(key === null ? null : formatKey(key)).toBe(expected);
  });

  it('accepts null and undefined', () => {
    expect(parseKey(null)).toBeNull();
    expect(parseKey(undefined)).toBeNull();
  });

  it('flags a bare "M" as ambiguous between major and an upper-cased minor marker', () => {
    expect(parseKeyDetailed('AM')).toEqual({ key: keyCode(9, 'major'), bareMAmbiguous: true });
    expect(parseKeyDetailed('EBM')).toEqual({ key: keyCode(3, 'major'), bareMAmbiguous: true });
    // Lower case "m", or a spelled out word, is never ambiguous.
    expect(parseKeyDetailed('Am')).toEqual({ key: keyCode(9, 'minor'), bareMAmbiguous: false });
    expect(parseKeyDetailed('A MAJOR')).toEqual({ key: keyCode(9, 'major'), bareMAmbiguous: false });
    expect(parseKeyDetailed('8A')).toEqual({ key: keyCode(9, 'minor'), bareMAmbiguous: false });
    expect(parseKeyDetailed('')).toEqual({ key: null, bareMAmbiguous: false });
  });
});

describe('key notations', () => {
  const aMinor = keyCode(9, 'minor');
  const cMajor = keyCode(0, 'major');

  it('renders the three notations', () => {
    expect(formatKey(aMinor, 'number-letter')).toBe('8A');
    expect(formatKey(aMinor, 'open-key')).toBe('1m');
    expect(formatKey(aMinor, 'musical')).toBe('A minor');
    expect(formatKey(cMajor, 'open-key')).toBe('1d');
    expect(formatKey(keyCode(6, 'minor'), 'musical')).toBe('F# minor');
    expect(formatKey(keyCode(10, 'major'), 'musical')).toBe('Bb major');
  });

  it('round-trips all 24 keys through every notation', () => {
    for (const mode of ['major', 'minor'] as const) {
      for (let tonic = 0; tonic < 12; tonic++) {
        const key = keyCode(tonic, mode);
        for (const notation of ['number-letter', 'open-key', 'musical'] as const) {
          expect(parseKey(formatKey(key, notation))).toEqual(key);
        }
        expect(keyFromWheel(wheelNumber(key), mode)).toEqual(key);
      }
    }
  });

  it('reads Traktor key indexes', () => {
    expect(keyFromTraktorIndex(0)).toEqual(cMajor);
    expect(keyFromTraktorIndex(21)).toEqual(aMinor);
    expect(keyFromTraktorIndex(24)).toBeNull();
    expect(keyFromTraktorIndex(-1)).toBeNull();
  });

  it('transposes around the octave', () => {
    expect(transpose(keyCode(11, 'minor'), 2)).toEqual(keyCode(1, 'minor'));
    expect(transpose(cMajor, -1)).toEqual(keyCode(11, 'major'));
  });
});
