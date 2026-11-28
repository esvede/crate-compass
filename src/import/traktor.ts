import { keyFromTraktorIndex } from '../core/keys';
import { clean, compact, keyColumnHasCase, optionalText, readKey, toBpm, toDurationSec, toPositiveNumber, toYear } from './common';
import type { DraftTrack, ParsedImport } from './common';
import { ImportError } from './errors';
import { child, children, parseXml } from './xml';
import type { XmlElement } from './xml';

/** Traktor writes paths as "/:Music/:House/:" plus a file name. */
function entryPath(location: XmlElement | undefined): string | undefined {
  if (!location) return undefined;
  const dir = (location.attrs.DIR ?? '').replace(/\/:/g, '/');
  const file = location.attrs.FILE ?? '';
  const path = `${location.attrs.VOLUME ?? ''}${dir}${file}`;
  return path === '' ? undefined : path;
}

/** Traktor collection or playlist file (.nml). */
export function importTraktorNml(text: string, root: XmlElement = parseXml(text)): ParsedImport {
  const collection = root.name === 'NML' ? child(root, 'COLLECTION') : undefined;
  if (!collection) throw new ImportError('No <COLLECTION> found. Is this a Traktor NML file?');

  const out: ParsedImport = { format: 'traktor-nml', tracks: [], unreadableRows: [] };
  const entries = children(collection, 'ENTRY');
  const keyHasCase = keyColumnHasCase(entries.map((entry) => child(entry, 'INFO')?.attrs.KEY));
  entries.forEach((entry, index) => {
    const title = clean(entry.attrs.TITLE);
    if (title === '') {
      out.unreadableRows.push({ row: index + 1, reason: 'Entry without a title' });
      return;
    }
    const info = child(entry, 'INFO')?.attrs ?? {};
    const keyIndex = child(entry, 'MUSICAL_KEY')?.attrs.VALUE;
    const indexed = keyIndex !== undefined && keyIndex.trim() !== '' ? keyFromTraktorIndex(Number(keyIndex)) : null;
    const ranking = toPositiveNumber(info.RANKING);
    const track: DraftTrack = compact({
      title,
      artist: clean(entry.attrs.ARTIST),
      album: optionalText(child(entry, 'ALBUM')?.attrs.TITLE),
      genre: optionalText(info.GENRE),
      bpm: toBpm(child(entry, 'TEMPO')?.attrs.BPM),
      // the analysed key wins over the text tag
      ...(indexed ? { key: indexed } : readKey(info.KEY, keyHasCase)),
      rating: ranking === undefined ? undefined : Math.min(5, Math.round(ranking / 51)),
      durationSec: toDurationSec(info.PLAYTIME),
      label: optionalText(info.LABEL),
      year: toYear(info.RELEASE_DATE),
      source: compact({ format: 'traktor-nml' as const, path: entryPath(child(entry, 'LOCATION')) }),
      tags: [],
    });
    out.tracks.push(track);
  });
  return out;
}
