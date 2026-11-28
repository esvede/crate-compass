import type { SourceFormat } from '../core/types';
import type { ParsedImport } from './common';
import { guessCsvMapping, importCsv, parseCsv } from './csv';
import type { CsvMapping, CsvTable } from './csv';
import { importDiscogsCsv, isDiscogsCsv } from './discogs';
import { ImportError } from './errors';
import { importM3u, looksLikeM3u } from './m3u';
import { importRekordboxXml } from './rekordbox';
import { importTraktorNml } from './traktor';
import { importVirtualDjXml } from './virtualdj';
import { parseXml } from './xml';

export { ImportError } from './errors';
export { buildLibrary } from './report';
export { CSV_FIELDS, guessCsvMapping, importCsv, parseCsv } from './csv';
export type { CsvField, CsvMapping, CsvTable } from './csv';
export type { ParsedImport } from './common';

/** Turn file bytes into text. Handles UTF-8, UTF-16 with a byte order mark, and legacy Windows text. */
export function decodeFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\ufeff/, '');
  } catch {
    // plain .m3u files are often written in the Windows code page
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Recognise the format from the content alone. The file name is never used. */
export function detectFormat(input: string): SourceFormat {
  const text = input.replace(/^\ufeff/, '').trimStart();
  if (text === '') throw new ImportError('The file is empty.');
  if (text.slice(0, 4000).includes('\u0000')) {
    throw new ImportError('This file is not text. Export the library as XML, NML, CSV or M3U.');
  }
  if (text.startsWith('<')) {
    const head = text.slice(0, 4000);
    if (/<DJ_PLAYLISTS[\s>]/.test(head)) return 'rekordbox-xml';
    if (/<NML[\s>]/.test(head)) return 'traktor-nml';
    if (/<VirtualDJ_Database[\s>]/.test(head)) return 'virtualdj-xml';
    throw new ImportError('This XML is not a rekordbox, Traktor or VirtualDJ library.');
  }
  if (looksLikeM3u(text)) return 'm3u';
  return isDiscogsCsv(parseCsv(text)) ? 'discogs-csv' : 'csv';
}

export type PreparedImport =
  | { kind: 'ready'; parsed: ParsedImport }
  /** A CSV: show the guessed columns, let the user confirm, then call importCsv. */
  | { kind: 'csv'; table: CsvTable; mapping: CsvMapping };

/** Read a library export. Everything except a plain CSV imports in one go. */
export function prepareImport(input: string): PreparedImport {
  const text = input.replace(/^\ufeff/, '');
  const format = detectFormat(text);
  switch (format) {
    case 'rekordbox-xml':
      return { kind: 'ready', parsed: importRekordboxXml(text, parseXml(text)) };
    case 'traktor-nml':
      return { kind: 'ready', parsed: importTraktorNml(text, parseXml(text)) };
    case 'virtualdj-xml':
      return { kind: 'ready', parsed: importVirtualDjXml(text, parseXml(text)) };
    case 'm3u':
      return { kind: 'ready', parsed: importM3u(text) };
    case 'discogs-csv':
      return { kind: 'ready', parsed: importDiscogsCsv(parseCsv(text)) };
    default: {
      const table = parseCsv(text);
      return { kind: 'csv', table, mapping: guessCsvMapping(table) };
    }
  }
}

/** Import with the guessed columns, for callers that have no user to ask. */
export function importText(input: string): ParsedImport {
  const prepared = prepareImport(input);
  return prepared.kind === 'ready' ? prepared.parsed : importCsv(prepared.table, prepared.mapping);
}
