import type { Track } from '../core/types';

function slug(text: string): string {
  const cleaned = text.replace(/[\\/:*?"<>|]/g, '').trim();
  return cleaned === '' ? 'Untitled' : cleaned;
}

/** A path to put on the entry line when the track has none of its own: not a real file, but
 * something that still reads as "Artist - Title" in a player that cannot resolve it. */
function fallbackPath(track: Track): string {
  const name = track.artist ? `${slug(track.artist)} - ${slug(track.title)}` : slug(track.title);
  return `${name}.mp3`;
}

/**
 * An extended M3U8 playlist in set order. `src/import/m3u.ts` reads the "Artist - Title" label off
 * the #EXTINF line first, so that round-trips even when the path itself does not (a track without
 * a known file location still comes back with the right artist and title).
 */
export function exportM3u8(tracks: readonly Track[]): string {
  const lines = ['#EXTM3U'];
  for (const track of tracks) {
    const label = track.artist ? `${track.artist} - ${track.title}` : track.title;
    const duration = track.durationSec ?? -1;
    lines.push(`#EXTINF:${duration},${label}`);
    lines.push(track.source.path ?? fallbackPath(track));
  }
  lines.push('');
  return lines.join('\n');
}
