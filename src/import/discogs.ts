import { clean, compact, optionalText, toPositiveNumber, toYear } from './common';
import type { DraftTrack, ParsedImport } from './common';
import type { CsvTable } from './csv';
import type { VinylFormat } from '../core/types';

const norm = (h: string): string => h.toLowerCase().replace(/[^a-z#_]/g, '');

export function isDiscogsCsv(table: CsvTable): boolean {
  const headers = new Set(table.headers.map(norm));
  return table.hasHeader && headers.has('catalog#') && headers.has('release_id');
}

/** LP beats 12" beats 7": a "2xLP" or boxed set is still described best by LP, and a format string
 * naming more than one size (rare, but Discogs allows it) should read as the larger, more common one. */
function vinylFormatFromText(format: string): VinylFormat | undefined {
  // "LP" without a leading boundary: a box set often reads "2xLP", with no boundary between the
  // digit-and-x prefix and the format itself.
  if (/LP\b/.test(format)) return 'LP';
  if (/\b12"/.test(format)) return '12"';
  if (/\b7"/.test(format)) return '7"';
  return undefined;
}

function vinylFromFormat(format: string): DraftTrack['vinyl'] | undefined {
  if (!/vinyl|LP\b|\b(7|10|12)"|RPM|shellac|flexi|lathe|acetate/i.test(format)) return undefined;
  const rpm = /\b(33|45|78)\b/.exec(format)?.[1];
  return compact({ rpm: rpm ? (Number(rpm) as 33 | 45 | 78) : undefined, format: vinylFormatFromText(format) });
}

/**
 * Discogs collection export. Each row is a release, not a track, so a release becomes one item.
 * Key and BPM are not in the export and stay empty.
 */
export function importDiscogsCsv(table: CsvTable): ParsedImport {
  const column = (name: string): number => table.headers.findIndex((h) => norm(h) === name);
  const col = {
    catno: column('catalog#'),
    artist: column('artist'),
    title: column('title'),
    label: column('label'),
    format: column('format'),
    rating: column('rating'),
    released: column('released'),
    id: column('release_id'),
    folder: column('collectionfolder'),
  };
  const out: ParsedImport = {
    format: 'discogs-csv',
    tracks: [],
    unreadableRows: table.badLines.map((b) => ({ row: b.line, reason: b.reason })),
  };
  table.rows.forEach((row, index) => {
    const get = (i: number): string => (i === -1 ? '' : clean(row[i]));
    const line = table.rowLines[index] ?? index + 1;
    const title = get(col.title);
    if (title === '') {
      out.unreadableRows.push({ row: line, reason: 'Release without a title' });
      return;
    }
    const folder = get(col.folder);
    const discogsId = optionalText(get(col.id));
    let vinyl = vinylFromFormat(get(col.format));
    // The release id is the stable key the record view groups tracks by: Discogs gives one per row,
    // ready for the day several tracks of the same pressing share it.
    if (vinyl && discogsId) vinyl = { ...vinyl, releaseId: discogsId };
    const track: DraftTrack = compact({
      title,
      // Discogs numbers artists that share a name: "Name (2)"
      artist: get(col.artist).replace(/\s\(\d+\)(?=$|,| &| \/)/g, ''),
      rating: toPositiveNumber(get(col.rating)),
      // Discogs joins several labels and numbers with a comma; keep the first
      label: optionalText(get(col.label).split(',')[0]?.replace(/\s\(\d+\)$/, '')),
      catalogNumber: optionalText(get(col.catno).split(',')[0]),
      year: toYear(get(col.released)),
      source: compact({ format: 'discogs-csv' as const, discogsId }),
      vinyl,
      tags: folder !== '' && folder.toLowerCase() !== 'uncategorized' ? [folder] : [],
    });
    out.tracks.push(track);
  });
  out.unreadableRows.sort((a, b) => a.row - b.row);
  return out;
}
