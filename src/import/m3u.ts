import { clean, compact, fromFileName } from './common';
import type { DraftTrack, ParsedImport } from './common';
import { ImportError } from './errors';

const AUDIO_FILE = /\.(mp3|m4a|aac|aiff?|wav|flac|ogg|opus|wma|alac|mp4)$/i;

export function looksLikeM3u(text: string): boolean {
  const lines = text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter((l) => l !== '');
  if (lines.length === 0) return false;
  if ((lines[0] as string).startsWith('#EXTM3U')) return true;
  const paths = lines.filter((l) => !l.startsWith('#'));
  return paths.length > 0 && paths.every((l) => AUDIO_FILE.test(l));
}

/** M3U and M3U8 playlists, with or without #EXTINF lines. */
export function importM3u(text: string): ParsedImport {
  if (!looksLikeM3u(text)) throw new ImportError('This does not look like an M3U playlist.');
  const out: ParsedImport = { format: 'm3u', tracks: [], unreadableRows: [] };
  let info: { durationSec?: number; label: string } | null = null;

  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === '') return;
    if (line.startsWith('#EXTINF:')) {
      const m = /^#EXTINF:\s*(-?\d+(?:\.\d+)?)?[^,]*,(.*)$/.exec(line);
      if (!m) {
        out.unreadableRows.push({ row: index + 1, reason: 'Unreadable #EXTINF line' });
        info = null;
        return;
      }
      const seconds = Number(m[1]);
      info = { label: clean(m[2]), ...(seconds > 0 ? { durationSec: Math.round(seconds) } : {}) };
      return;
    }
    if (line.startsWith('#')) return;
    if (line.includes(String.fromCharCode(0))) {
      out.unreadableRows.push({ row: index + 1, reason: 'Line is not text' });
      info = null;
      return;
    }
    const fromFile = fromFileName(line);
    let { artist, title } = fromFile;
    if (info && info.label !== '') {
      const parts = info.label.split(/\s+-\s+/);
      if (parts.length >= 2) {
        artist = clean(parts[0]);
        title = clean(parts.slice(1).join(' - '));
      } else {
        title = info.label;
        artist = '';
      }
    }
    if (title === '') {
      out.unreadableRows.push({ row: index + 1, reason: 'Entry without a title' });
    } else {
      const track: DraftTrack = compact({
        title,
        artist,
        durationSec: info?.durationSec,
        source: { format: 'm3u' as const, path: line },
        tags: [],
      });
      out.tracks.push(track);
    }
    info = null;
  });

  if (out.tracks.length === 0 && out.unreadableRows.length === 0) throw new ImportError('The playlist is empty.');
  return out;
}
