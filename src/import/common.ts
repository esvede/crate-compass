import { parseKeyDetailed } from '../core/keys';
import type { KeyCode, SourceFormat, Track, UnreadableRow } from '../core/types';

/** What every importer returns. Ids, flags and the report are added afterwards. */
export interface ParsedImport {
  format: SourceFormat;
  tracks: DraftTrack[];
  unreadableRows: UnreadableRow[];
}

export type DraftTrack = Omit<Track, 'id' | 'flags'> & { unreadableKey?: boolean; ambiguousKey?: boolean };

export function clean(value: string | undefined | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/** "128.00" and "140,00" are numbers; "", "abc", "0" and "Infinity" are not. */
export function toPositiveNumber(raw: string | undefined | null): number | undefined {
  const text = clean(raw).replace(',', '.');
  if (text === '') return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function toBpm(raw: string | undefined | null): number | undefined {
  const n = toPositiveNumber(raw);
  return n !== undefined && n >= 20 && n <= 400 ? Math.round(n * 100) / 100 : undefined;
}

/** Seconds from "372", "6:12" or "1:02:03". */
export function toDurationSec(raw: string | undefined | null): number | undefined {
  const text = clean(raw);
  if (/^\d+(:\d{1,2}){1,2}$/.test(text)) {
    return text.split(':').reduce((total, part) => total * 60 + Number(part), 0) || undefined;
  }
  const n = toPositiveNumber(text);
  return n === undefined ? undefined : Math.round(n);
}

export function toEnergy(raw: string | undefined | null): number | undefined {
  const n = toPositiveNumber(raw);
  return n !== undefined && n >= 1 && n <= 10 ? Math.round(n) : undefined;
}

export function toYear(raw: string | undefined | null): number | undefined {
  const m = /\b(19|20)\d{2}\b/.exec(clean(raw));
  return m ? Number(m[0]) : undefined;
}

/**
 * Does any value in this key column use a lowercase letter? If so, case carries meaning in this
 * file (a capital "M" is then a deliberate major marker, distinct from lowercase "m" for minor).
 * If every value is upper case, that distinction does not exist.
 */
export function keyColumnHasCase(values: Iterable<string | undefined | null>): boolean {
  for (const v of values) {
    if (v && /[a-z]/.test(v)) return true;
  }
  return false;
}

/**
 * Key text to KeyCode, whether there was text that could not be read, and whether a bare "M" was
 * read as major only because there was nothing in the column to decide it either way.
 */
export function readKey(
  raw: string | undefined | null,
  columnHasCase = true,
): { key?: KeyCode; unreadableKey?: true; ambiguousKey?: true } {
  const text = clean(raw);
  if (text === '') return {};
  const { key, bareMAmbiguous } = parseKeyDetailed(text);
  if (!key) return { unreadableKey: true };
  if (bareMAmbiguous && !columnHasCase) return { key, ambiguousKey: true };
  return { key };
}

/** Cleaned text, or undefined when there is none. */
export function optionalText(value: string | undefined | null): string | undefined {
  const cleaned = clean(value);
  return cleaned === '' ? undefined : cleaned;
}

type Compact<T> = { [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};

/** Drop the fields without a value, so optional fields stay absent. */
export function compact<T extends object>(value: T): Compact<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) out[k] = v;
  }
  return out as Compact<T>;
}

/** "Artist - Title" from a file path, for playlists without tags. */
export function fromFileName(path: string): { artist: string; title: string } {
  const file = decodeURIComponentSafe(path.split(/[\\/]/).pop() ?? path).replace(/\.[a-z0-9]{2,5}$/i, '');
  const parts = file.replace(/^\d{1,3}[.\s_-]+(?=\S)/, '').split(/\s+-\s+/);
  if (parts.length >= 2) return { artist: clean(parts[0]), title: clean(parts.slice(1).join(' - ')) };
  return { artist: '', title: clean(file) };
}

function decodeURIComponentSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
