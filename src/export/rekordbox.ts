import { formatKey } from '../core/keys';
import type { Track } from '../core/types';

/**
 * Every attribute value here sits between double quotes, so the five markup characters have to go.
 * A newline, a carriage return or a tab has to go as well, but for another reason: an XML reader
 * turns a literal one inside an attribute into a plain space, so a title or a path written with a
 * line break in it came back as a different title. As a character reference it survives.
 */
function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;')
    .replace(/\t/g, '&#9;');
}

/** rekordbox stores a file path as a "file://localhost" URL, percent-encoded. A Windows path (with
 * a drive letter) gets a leading slash before the drive letter, same as a real rekordbox export;
 * `locationToPath` in `src/import/rekordbox.ts` knows to remove exactly that slash again. */
function trackLocation(track: Track): string | undefined {
  const path = track.source.path;
  if (!path) return undefined;
  const slashed = path.replace(/\\/g, '/');
  const withLeadingSlash = slashed.startsWith('/') ? slashed : `/${slashed}`;
  return `file://localhost${encodeURI(withLeadingSlash)}`;
}

function trackAttrs(track: Track, trackId: number): string {
  const pairs: [string, string | undefined][] = [
    ['TrackID', String(trackId)],
    ['Name', track.title],
    ['Artist', track.artist],
    ['Album', track.album],
    ['Genre', track.genre],
    ['AverageBpm', track.bpm !== undefined ? track.bpm.toFixed(2) : undefined],
    ['Tonality', track.key ? formatKey(track.key, 'number-letter') : undefined],
    ['TotalTime', track.durationSec !== undefined ? String(track.durationSec) : undefined],
    // rekordbox stores star ratings as 0, 51, 102, 153, 204 or 255.
    ['Rating', track.rating !== undefined ? String(track.rating * 51) : undefined],
    ['Label', track.label],
    ['Year', track.year !== undefined ? String(track.year) : undefined],
    ['Location', trackLocation(track)],
  ];
  return pairs
    .filter((pair): pair is [string, string] => pair[1] !== undefined)
    .map(([name, value]) => `${name}="${xmlEscape(value)}"`)
    .join(' ');
}

/**
 * A rekordbox collection XML holding the set as both the full collection and a playlist, in set
 * order. rekordbox, and this app's own importer, only need the attributes read by
 * `src/import/rekordbox.ts`; everything else about a real rekordbox export is left out.
 */
export function exportRekordboxXml(name: string, tracks: readonly Track[]): string {
  const collectionTracks = tracks
    .map((track, i) => `    <TRACK ${trackAttrs(track, i + 1)}/>`)
    .join('\n');
  const playlistTracks = tracks.map((_, i) => `        <TRACK Key="${i + 1}"/>`).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<DJ_PLAYLISTS Version="1.0.0">',
    `  <COLLECTION Entries="${tracks.length}">`,
    collectionTracks,
    '  </COLLECTION>',
    '  <PLAYLISTS>',
    '    <NODE Type="0" Name="ROOT" Count="1">',
    `      <NODE Type="1" Name="${xmlEscape(name)}" Entries="${tracks.length}">`,
    playlistTracks,
    '      </NODE>',
    '    </NODE>',
    '  </PLAYLISTS>',
    '</DJ_PLAYLISTS>',
    '',
  ].join('\n');
}
