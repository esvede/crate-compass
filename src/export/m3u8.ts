import type { Track } from '../core/types';

function slug(text: string): string {
  const cleaned = oneLine(text).replace(/[\\/:*?"<>|]/g, '').trim();
  return cleaned === '' ? 'Untitled' : cleaned;
}

/** A path to put on the entry line when the track has none of its own: not a real file, but
 * something that still reads as "Artist - Title" in a player that cannot resolve it. */
function fallbackPath(track: Track): string {
  const name = track.artist ? `${slug(track.artist)} - ${slug(track.title)}` : slug(track.title);
  return `${name}.mp3`;
}

/** A line in an M3U8 file is one text line: a stray newline in a title or artist would corrupt the
 * file's structure, so it is flattened to a space. */
function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * An extended M3U8 playlist in set order. `src/import/m3u.ts` reads the title off the #EXTINF line
 * and, when present, the artist off an #EXTART line. An #EXTART line (even an empty one, for a
 * track with no artist) is always written: without it, a title that itself contains " - " (and no
 * artist) would come back from a plain "Artist - Title" split with a false artist invented out of
 * its own first half.
 */
export function exportM3u8(tracks: readonly Track[]): string {
  const lines = ['#EXTM3U'];
  for (const track of tracks) {
    const duration = track.durationSec ?? -1;
    lines.push(`#EXTINF:${duration},${oneLine(track.title)}`);
    lines.push(`#EXTART:${oneLine(track.artist)}`);
    // The location is a line of its own: a stray newline in a path (or in the artist and title the
    // fallback is built from) would split one entry into two and break every entry after it.
    const path = oneLine(track.source.path ?? '');
    lines.push(path === '' ? fallbackPath(track) : path);
  }
  lines.push('');
  return lines.join('\n');
}
