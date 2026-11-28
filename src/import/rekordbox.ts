import { clean, compact, keyColumnHasCase, optionalText, readKey, toBpm, toDurationSec, toPositiveNumber, toYear } from './common';
import type { DraftTrack, ParsedImport } from './common';
import { ImportError } from './errors';
import { child, children, parseXml } from './xml';
import type { XmlElement } from './xml';

/** Sampler sounds and demo loops that the application adds to every collection. */
const SYSTEM_NAMES = new Set(['NOISE', 'SINEWAVE', 'SIREN', 'HORN']);

function isSystemTrack(a: Record<string, string>): boolean {
  const artist = clean(a.Artist).toLowerCase();
  const label = clean(a.Label).toLowerCase();
  if (SYSTEM_NAMES.has(clean(a.Name).toUpperCase())) return true;
  if (label === 'loopmasters' || artist === 'loopmasters' || artist === 'rekordbox') return true;
  return false;
}

function locationToPath(location: string | undefined): string | undefined {
  const text = clean(location);
  if (text === '') return undefined;
  const path = text.replace(/^file:\/\/localhost/, '').replace(/^file:\/\//, '');
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Collection XML: File > Export Collection in xml format. */
export function importRekordboxXml(text: string, root: XmlElement = parseXml(text)): ParsedImport {
  const collection = root.name === 'DJ_PLAYLISTS' ? child(root, 'COLLECTION') : undefined;
  if (!collection) throw new ImportError('No <COLLECTION> found. Is this a rekordbox collection XML?');

  const out: ParsedImport = { format: 'rekordbox-xml', tracks: [], unreadableRows: [] };
  const tracksEl = children(collection, 'TRACK');
  const keyHasCase = keyColumnHasCase(tracksEl.map((el) => el.attrs.Tonality));
  tracksEl.forEach((el, index) => {
    const a = el.attrs;
    if (isSystemTrack(a)) return;
    const title = clean(a.Name);
    if (title === '') {
      out.unreadableRows.push({ row: index + 1, reason: 'Track without a title' });
      return;
    }
    const rating = toPositiveNumber(a.Rating);
    const path = locationToPath(a.Location);
    const track: DraftTrack = compact({
      title,
      artist: clean(a.Artist),
      album: optionalText(a.Album),
      genre: optionalText(a.Genre),
      bpm: toBpm(a.AverageBpm),
      ...readKey(a.Tonality, keyHasCase),
      // rekordbox stores stars as 0, 51, 102, 153, 204, 255
      rating: rating === undefined ? undefined : Math.min(5, Math.round(rating / 51)),
      durationSec: toDurationSec(a.TotalTime),
      label: optionalText(a.Label),
      year: toYear(a.Year),
      source: compact({ format: 'rekordbox-xml' as const, path }),
      tags: [],
    });
    out.tracks.push(track);
  });
  return out;
}
