import type { KeyCode } from './types';

export type KeyNotation = 'number-letter' | 'open-key' | 'musical';

export const KEY_NOTATION_LABELS: Record<KeyNotation, string> = {
  'number-letter': 'Number + letter (8A)',
  'open-key': 'Open Key (8m)',
  musical: 'Musical (A minor)',
};

const mod12 = (n: number): number => ((n % 12) + 12) % 12;

const NATURALS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11, h: 11 };

const MAJOR_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

const MINOR_WORDS = new Set(['m', 'min', 'minor', 'moll', 'mi', 'mineur']);
const MAJOR_WORDS = new Set(['', 'maj', 'major', 'dur', 'majeur']);

export function keyCode(tonic: number, mode: KeyCode['mode']): KeyCode {
  return { tonic: mod12(tonic), mode };
}

export function sameKey(a: KeyCode, b: KeyCode): boolean {
  return a.tonic === b.tonic && a.mode === b.mode;
}

/** Position 1..12 on the key wheel. 8 is A minor and C major; one step up is a fifth up. */
export function wheelNumber(key: KeyCode): number {
  const anchor = key.mode === 'minor' ? 9 : 0;
  return mod12(7 * (key.tonic - anchor) + 7) + 1;
}

export function keyFromWheel(number: number, mode: KeyCode['mode']): KeyCode {
  const anchor = mode === 'minor' ? 9 : 0;
  return keyCode(anchor + 7 * (number - 8), mode);
}

export function transpose(key: KeyCode, semitones: number): KeyCode {
  return keyCode(key.tonic + semitones, key.mode);
}

/** Traktor stores keys in NML as 0..11 (C..B major) and 12..23 (C..B minor). */
export function keyFromTraktorIndex(value: number): KeyCode | null {
  if (!Number.isInteger(value) || value < 0 || value > 23) return null;
  return keyCode(value % 12, value < 12 ? 'major' : 'minor');
}

/**
 * Read a key in any common notation: 8A, 08A, 8m, 8d, Am, A minor, A min, F#m, Gb maj, a-moll.
 * Returns null when the text is empty or not a key.
 */
export function parseKey(input: string | null | undefined): KeyCode | null {
  if (input === null || input === undefined) return null;
  const text = input
    .replace(/\u266f/g, '#')
    .replace(/\u266d/g, 'b')
    .replace(/\s+/g, ' ')
    .trim();
  if (text === '') return null;

  const numbered = /^0*(\d{1,2}) ?([abmd])$/i.exec(text);
  if (numbered) {
    const n = Number(numbered[1]);
    if (n < 1 || n > 12) return null;
    const letter = (numbered[2] as string).toLowerCase();
    if (letter === 'a') return keyFromWheel(n, 'minor');
    if (letter === 'b') return keyFromWheel(n, 'major');
    // Open Key: 1 is where number + letter has 8.
    return keyFromWheel(n + 7, letter === 'm' ? 'minor' : 'major');
  }

  const musical = /^([a-h])(#|b| ?sharp| ?flat|-sharp|-flat)?[ -]?([a-z]*)$/i.exec(text);
  if (!musical) return null;
  const natural = NATURALS[(musical[1] as string).toLowerCase()];
  if (natural === undefined) return null;
  const accidental = (musical[2] ?? '').toLowerCase().replace(/[ -]/g, '');
  const shift = accidental === '#' || accidental === 'sharp' ? 1 : accidental === '' ? 0 : -1;
  const rawMode = musical[3] ?? '';
  // A lone capital M is the jazz spelling for major; a lone small m is minor.
  const word = rawMode === 'M' ? 'maj' : rawMode.toLowerCase();
  if (MINOR_WORDS.has(word)) return keyCode(natural + shift, 'minor');
  if (MAJOR_WORDS.has(word)) return keyCode(natural + shift, 'major');
  return null;
}

export function formatKey(key: KeyCode, notation: KeyNotation = 'number-letter'): string {
  const n = wheelNumber(key);
  if (notation === 'number-letter') return `${n}${key.mode === 'minor' ? 'A' : 'B'}`;
  if (notation === 'open-key') return `${mod12(n - 8) + 1}${key.mode === 'minor' ? 'm' : 'd'}`;
  const names = key.mode === 'minor' ? MINOR_NAMES : MAJOR_NAMES;
  return `${names[key.tonic] as string} ${key.mode}`;
}
