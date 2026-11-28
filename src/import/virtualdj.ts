import { clean, compact, optionalText, fromFileName, keyColumnHasCase, readKey, toBpm, toDurationSec, toPositiveNumber, toYear } from './common';
import type { DraftTrack, ParsedImport } from './common';
import { ImportError } from './errors';
import { child, children, parseXml } from './xml';
import type { XmlElement } from './xml';

/** VirtualDJ stores tempo as the length of one beat in seconds (0.46875 is 128 BPM). */
function beatLengthToBpm(raw: string | undefined): number | undefined {
  const n = toPositiveNumber(raw);
  if (n === undefined) return undefined;
  return toBpm(String(n < 10 ? 60 / n : n));
}

/** VirtualDJ database.xml. */
export function importVirtualDjXml(text: string, root: XmlElement = parseXml(text)): ParsedImport {
  if (root.name !== 'VirtualDJ_Database') throw new ImportError('No <VirtualDJ_Database> found. Is this a VirtualDJ database.xml?');

  const out: ParsedImport = { format: 'virtualdj-xml', tracks: [], unreadableRows: [] };
  const songs = children(root, 'Song');
  const keyHasCase = keyColumnHasCase(
    songs.map((song) => clean(child(song, 'Tags')?.attrs.Key) || child(song, 'Scan')?.attrs.Key),
  );
  songs.forEach((song, index) => {
    const tags = child(song, 'Tags')?.attrs ?? {};
    const scan = child(song, 'Scan')?.attrs ?? {};
    const path = clean(song.attrs.FilePath);
    const fallback = fromFileName(path);
    const title = clean(tags.Title) || fallback.title;
    if (title === '') {
      out.unreadableRows.push({ row: index + 1, reason: 'Song without a title or file name' });
      return;
    }
    const stars = toPositiveNumber(tags.Stars);
    const track: DraftTrack = compact({
      title,
      artist: clean(tags.Author) || fallback.artist,
      album: optionalText(tags.Album),
      genre: optionalText(tags.Genre),
      bpm: beatLengthToBpm(tags.Bpm) ?? beatLengthToBpm(scan.Bpm),
      ...readKey(clean(tags.Key) || scan.Key, keyHasCase),
      rating: stars === undefined ? undefined : Math.min(5, Math.round(stars)),
      durationSec: toDurationSec(child(song, 'Infos')?.attrs.SongLength),
      label: optionalText(tags.Label),
      year: toYear(tags.Year),
      source: compact({ format: 'virtualdj-xml' as const, path: optionalText(path) }),
      tags: [],
    });
    out.tracks.push(track);
  });
  return out;
}
