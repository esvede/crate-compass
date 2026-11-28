import { formatKey } from '../core/keys';
import type { Track } from '../core/types';

/** Header names chosen to match `SYNONYMS` in `src/import/csv.ts` exactly, so a re-import maps
 * every column back by its exact name instead of guessing from content. */
const HEADERS = ['Title', 'Artist', 'BPM', 'Key', 'Genre', 'Energy', 'Album', 'Duration', 'Rating', 'Label', 'Year', 'Path'];

/** A cell starting with "=", "+", "-" or "@" opens as a formula in a spreadsheet, not as text: a
 * leading quote stops that (a spreadsheet drops the quote on display; our own importer undoes it
 * in `unescapeFormulaGuard`). A lone carriage return has to be quoted too: the rows themselves are
 * separated by CRLF, so an unquoted CR inside a cell would start a new row halfway through. */
function cell(value: string): string {
  const guarded = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

function row(track: Track): string {
  const values = [
    track.title,
    track.artist,
    track.bpm !== undefined ? String(track.bpm) : '',
    track.key ? formatKey(track.key, 'number-letter') : '',
    track.genre ?? '',
    track.energy !== undefined ? String(track.energy) : '',
    track.album ?? '',
    track.durationSec !== undefined ? String(track.durationSec) : '',
    track.rating !== undefined ? String(track.rating) : '',
    track.label ?? '',
    track.year !== undefined ? String(track.year) : '',
    track.source.path ?? '',
  ];
  return values.map(cell).join(',');
}

/** The set as a CSV, in set order, with headers this app's own CSV importer recognises exactly. */
export function exportCsv(tracks: readonly Track[]): string {
  return [HEADERS.join(','), ...tracks.map(row), ''].join('\r\n');
}
