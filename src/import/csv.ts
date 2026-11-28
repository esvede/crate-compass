import { parseKey } from '../core/keys';
import { clean, compact, keyColumnHasCase, optionalText, readKey, toBpm, toDurationSec, toEnergy, toPositiveNumber, toYear } from './common';
import type { DraftTrack, ParsedImport } from './common';
import { ImportError } from './errors';

export interface CsvTable {
  delimiter: string;
  /** Header names, or "Column 1", "Column 2" when the file has no header row. */
  headers: string[];
  hasHeader: boolean;
  rows: string[][];
  /** 1-based line in the file for each row. */
  rowLines: number[];
  /** Lines that could not be read at all, for example an unclosed quote. */
  badLines: { line: number; reason: string }[];
}

export const CSV_FIELDS = ['title', 'artist', 'bpm', 'key', 'genre', 'energy', 'album', 'duration', 'rating', 'label', 'year', 'path'] as const;
export type CsvField = (typeof CSV_FIELDS)[number];
/** Column index per field; null: not in the file. */
export type CsvMapping = Record<CsvField, number | null>;

const SYNONYMS: Record<CsvField, string[]> = {
  title: ['title', 'track title', 'track name', 'name', 'song', 'track', 'titel', 'naam', 'nummer'],
  artist: ['artist', 'artists', 'artist name', 'author', 'artiest', 'interpret', 'kunstler'],
  bpm: ['bpm', 'tempo', 'average bpm', 'averagebpm'],
  key: ['key', 'tonality', 'initial key', 'musical key', 'camelot', 'toonsoort', 'tonart', 'key text'],
  genre: ['genre', 'style', 'stijl'],
  energy: ['energy', 'energy level', 'energie'],
  album: ['album', 'release', 'album title'],
  duration: ['duration', 'time', 'length', 'duur', 'tijd', 'total time', 'dauer'],
  rating: ['rating', 'stars', 'waardering', 'beoordeling', 'bewertung'],
  label: ['label', 'record label'],
  year: ['year', 'jaar', 'released', 'release date', 'date', 'jahr'],
  path: ['path', 'file path', 'filepath', 'location', 'file', 'filename'],
};

function detectDelimiter(text: string): string {
  const firstLines = text.split(/\r\n|\r|\n/).filter((l) => l.trim() !== '').slice(0, 10);
  let best = ',';
  let bestScore = 0;
  for (const delimiter of ['\t', ';', ',', '|']) {
    const counts = firstLines.map((l) => l.split(delimiter).length - 1);
    const min = Math.min(...counts);
    // a real delimiter appears on every line; prefer the one that appears most
    if (min > bestScore) {
      best = delimiter;
      bestScore = min;
    }
  }
  return best;
}

function splitRows(text: string, delimiter: string): { rows: string[][]; lines: number[]; bad: CsvTable['badLines'] } {
  const rows: string[][] = [];
  const lines: number[] = [];
  const bad: CsvTable['badLines'] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const endRow = (): void => {
    row.push(cell);
    cell = '';
    if (row.some((c) => c.trim() !== '')) {
      rows.push(row);
      lines.push(rowLine);
    }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else if ((ch === '\n' || ch === '\r') && looksLikeRowStart(text, i, delimiter)) {
        // an unclosed quote: give up on this row instead of swallowing the rest of the file
        bad.push({ line: rowLine, reason: 'Quote is never closed' });
        quoted = false;
        row = [];
        cell = '';
        if (ch === '\r' && text[i + 1] === '\n') i++;
        line++;
        rowLine = line;
      } else {
        if (ch === '\n') line++;
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
    } else {
      cell += ch;
    }
  }
  if (quoted) bad.push({ line: rowLine, reason: 'Quote is never closed' });
  else if (cell !== '' || row.length > 0) endRow();
  return { rows, lines, bad };
}

/** Inside a quote at a line break: does the quote plausibly continue, or did someone forget to close it? */
function looksLikeRowStart(text: string, at: number, delimiter: string): boolean {
  const rest = text.slice(at + 1, at + 2000);
  const nextQuote = rest.indexOf('"');
  if (nextQuote === -1) return true;
  // A multi-line cell closes with a quote followed by a delimiter or a line end.
  const after = rest[nextQuote + 1];
  const closes = after === undefined || after === delimiter || after === '\n' || after === '\r';
  return !closes || rest.slice(0, nextQuote).split(/\r\n|\r|\n/).length > 20;
}

const norm = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9#]+/g, ' ')
    .trim();

/** Is `word` present in `text` as a whole word (not as part of a longer word)? */
function hasWord(text: string, word: string): boolean {
  return new RegExp(`(?:^| )${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(text);
}

/**
 * Words that only count as a synonym when they are the whole header, never inside a longer one:
 * standing alone they say enough, but as part of another name they usually mean something else
 * ("Date Added" and "Date Modified" are not a release year just because they contain "date").
 */
const EXACT_ONLY_WORDS: Partial<Record<CsvField, string[]>> = {
  year: ['date'],
};

function exactHeaderField(header: string): CsvField | null {
  const h = norm(header);
  if (h === '') return null;
  for (const field of CSV_FIELDS) {
    if (SYNONYMS[field].includes(h)) return field;
  }
  return null;
}

/** A header like "Tempo (BPM)" or "Artiest(en)" contains a synonym as a word alongside other text.
 * Prefer the longest matching synonym to avoid short, generic words. */
function wordHeaderField(header: string): CsvField | null {
  const h = norm(header);
  if (h === '') return null;
  let best: CsvField | null = null;
  let bestLength = 0;
  for (const field of CSV_FIELDS) {
    const exactOnly = new Set(EXACT_ONLY_WORDS[field]);
    for (const synonym of SYNONYMS[field]) {
      if (exactOnly.has(synonym)) continue;
      if (synonym.length > bestLength && hasWord(h, synonym)) {
        best = field;
        bestLength = synonym.length;
      }
    }
  }
  return best;
}

function headerField(header: string): CsvField | null {
  return exactHeaderField(header) ?? wordHeaderField(header);
}

export function parseCsv(input: string): CsvTable {
  const text = input.replace(/^\ufeff/, '');
  if (text.includes('\u0000')) throw new ImportError('This file is not text. Export the library as CSV, XML or M3U.');
  const delimiter = detectDelimiter(text);
  const { rows, lines, bad } = splitRows(text, delimiter);
  if (rows.length === 0) throw new ImportError('The file is empty.');
  const width = Math.max(...rows.map((r) => r.length));
  if (width < 2) throw new ImportError('No columns found. A CSV needs at least a title and one more column.');

  const first = (rows[0] as string[]).map((c) => clean(c));
  const hasHeader = first.some((c) => headerField(c) !== null);
  const headers = hasHeader
    ? Array.from({ length: width }, (_, i) => first[i] || `Column ${i + 1}`)
    : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  return {
    delimiter,
    headers,
    hasHeader,
    rows: hasHeader ? rows.slice(1) : rows,
    rowLines: hasHeader ? lines.slice(1) : lines,
    badLines: bad,
  };
}

/** Share of non-empty sample values in a column that pass a test. */
function share(table: CsvTable, column: number, test: (value: string) => boolean): number {
  let filled = 0;
  let hits = 0;
  for (const row of table.rows.slice(0, 200)) {
    const value = clean(row[column]);
    if (value === '') continue;
    filled++;
    if (test(value)) hits++;
  }
  return filled === 0 ? 0 : hits / filled;
}

/** Guess which column holds what: first by header name, then by what the values look like. */
export function guessCsvMapping(table: CsvTable): CsvMapping {
  const mapping = Object.fromEntries(CSV_FIELDS.map((f) => [f, null])) as CsvMapping;
  const used = new Set<number>();
  const take = (field: CsvField, column: number): void => {
    mapping[field] = column;
    used.add(column);
  };

  if (table.hasHeader) {
    // Pass 1: an exact header name wins regardless of column order, so "Key" always beats a
    // later "Key Lock" column and "Title" always beats a later "Track ID" column.
    table.headers.forEach((header, column) => {
      const field = exactHeaderField(header);
      if (field && mapping[field] === null) take(field, column);
    });
    // Pass 2: a synonym word inside a longer name, only for columns no exact match already claimed.
    table.headers.forEach((header, column) => {
      if (used.has(column)) return;
      const field = wordHeaderField(header);
      if (field && mapping[field] === null) take(field, column);
    });
  }

  const free = (): number[] => table.headers.map((_, i) => i).filter((i) => !used.has(i));
  const bestBy = (test: (value: string) => boolean, threshold: number): number | null => {
    let best: number | null = null;
    let bestShare = threshold;
    for (const column of free()) {
      const s = share(table, column, test);
      if (s > bestShare) {
        best = column;
        bestShare = s;
      }
    }
    return best;
  };

  if (mapping.key === null) {
    const column = bestBy((v) => !/^\d+$/.test(v) && v.length <= 12 && parseKey(v) !== null, 0.7);
    if (column !== null) take('key', column);
  }
  if (mapping.bpm === null) {
    const column = bestBy((v) => {
      const n = Number(v.replace(',', '.'));
      return Number.isFinite(n) && n >= 60 && n <= 220;
    }, 0.8);
    if (column !== null) take('bpm', column);
  }
  if (mapping.energy === null) {
    const column = bestBy((v) => /^(10|[1-9])$/.test(v), 0.9);
    if (column !== null) take('energy', column);
  }
  // Without a header: the first two free text columns are most often artist and title.
  if (mapping.title === null || mapping.artist === null) {
    const isText = (v: string): boolean => /[a-z]/i.test(v) && !/^\d+([.,:]\d+)*$/.test(v);
    const textColumns = free().filter((c) => share(table, c, isText) > 0.8);
    if (mapping.title === null && mapping.artist === null && textColumns.length >= 2) {
      take('artist', textColumns[0] as number);
      take('title', textColumns[1] as number);
    } else if (mapping.title === null && textColumns.length >= 1) {
      take('title', textColumns[0] as number);
    } else if (mapping.artist === null && textColumns.length >= 1) {
      // The title came from the header; the best remaining free text column is likely the artist.
      take('artist', textColumns[0] as number);
    }
  }
  return mapping;
}

/** A cell this app's own CSV export prefixed with a quote to stop a spreadsheet from reading it as
 * a formula (see `src/export/csv.ts`): undo that on the way back in. */
function unescapeFormulaGuard(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

/** Turn the rows into tracks with a mapping the user has seen and confirmed. */
export function importCsv(table: CsvTable, mapping: CsvMapping): ParsedImport {
  if (mapping.title === null) throw new ImportError('Choose which column holds the title.');
  const out: ParsedImport = {
    format: 'csv',
    tracks: [],
    unreadableRows: table.badLines.map((b) => ({ row: b.line, reason: b.reason })),
  };
  const keyColumn = mapping.key;
  const keyHasCase = keyColumnHasCase(keyColumn === null ? [] : table.rows.map((row) => row[keyColumn]));
  table.rows.forEach((row, index) => {
    const get = (field: CsvField): string => {
      const column = mapping[field];
      return column === null ? '' : unescapeFormulaGuard(clean(row[column]));
    };
    const line = table.rowLines[index] ?? index + 1;
    const title = get('title');
    if (title === '') {
      out.unreadableRows.push({ row: line, reason: 'Row without a title' });
      return;
    }
    const rating = toPositiveNumber(get('rating'));
    const path = optionalText(get('path'));
    const track: DraftTrack = compact({
      title,
      artist: get('artist'),
      album: optionalText(get('album')),
      genre: optionalText(get('genre')),
      bpm: toBpm(get('bpm')),
      ...readKey(get('key'), keyHasCase),
      energy: toEnergy(get('energy')),
      rating: rating === undefined ? undefined : Math.min(5, Math.round(rating > 5 ? rating / 51 : rating)),
      durationSec: toDurationSec(get('duration')),
      label: optionalText(get('label')),
      year: toYear(get('year')),
      source: compact({ format: 'csv' as const, path }),
      tags: [],
    });
    out.tracks.push(track);
  });
  out.unreadableRows.sort((a, b) => a.row - b.row);
  return out;
}
