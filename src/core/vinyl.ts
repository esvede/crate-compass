import type { Track, VinylFormat } from './types';

export const VINYL_FORMATS: readonly VinylFormat[] = ['LP', '12"', '7"'];

/**
 * A stable grouping key for the record a vinyl track belongs to: the track's own `releaseId` when
 * set, else the Discogs release id, else the catalogue number (two copies of the same pressing in a
 * library still group together). Null when the track carries no vinyl or release information at all.
 */
export function releaseKey(track: Track): string | null {
  if (!track.vinyl) return null;
  return importedReleaseKey(track);
}

/**
 * The record this track came in as, as far as the file says: its own release id, the Discogs
 * release, or the catalogue number. Null when the file named no record at all. Unlike `releaseKey`
 * this does not ask whether the track already carries vinyl fields, so it can be asked before a DJ
 * fills the first one in.
 */
export function importedReleaseKey(track: Track): string | null {
  if (track.vinyl?.releaseId) return track.vinyl.releaseId;
  if (track.source.discogsId) return `discogs:${track.source.discogsId}`;
  if (track.catalogNumber) return `catalog:${track.catalogNumber}`;
  return null;
}

export interface RecordGroup {
  key: string;
  title: string;
  artist?: string;
  label?: string;
  catalogNumber?: string;
  year?: number;
  format?: VinylFormat;
  tracks: Track[];
}

function positionOrder(position: string | undefined): number {
  if (position === undefined) return Number.MAX_SAFE_INTEGER;
  const n = Number(position);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

/** Tracks on vinyl, grouped by the record they belong to, each group's tracks ordered by side then position. */
export function groupByRelease(tracks: readonly Track[]): RecordGroup[] {
  const groups = new Map<string, Track[]>();
  for (const t of tracks) {
    const key = releaseKey(t);
    if (key === null) continue;
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  }
  const result: RecordGroup[] = [];
  for (const [key, list] of groups) {
    const ordered = [...list].sort(
      (a, b) => (a.vinyl?.side ?? '').localeCompare(b.vinyl?.side ?? '') || positionOrder(a.vinyl?.position) - positionOrder(b.vinyl?.position),
    );
    const first = ordered[0] as Track;
    // The name the DJ gave the record wins over the album from the file: it is what they look for
    // in their crate. Falling back to the album, and to the track title for a one-track record.
    const named = ordered.find((t) => t.vinyl?.record)?.vinyl?.record;
    result.push({
      key,
      title: named ?? first.album ?? first.title,
      tracks: ordered,
      ...(first.artist ? { artist: first.artist } : {}),
      ...(first.label !== undefined ? { label: first.label } : {}),
      ...(first.catalogNumber !== undefined ? { catalogNumber: first.catalogNumber } : {}),
      ...(first.year !== undefined ? { year: first.year } : {}),
      ...(first.vinyl?.format !== undefined ? { format: first.vinyl.format } : {}),
    });
  }
  return result.sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * A calm, non-judgmental note for a set transition between two vinyl tracks: staying on the same
 * record but a different side needs a flip, a different record needs a swap. This is information a
 * vinyl DJ needs mid-set, not a problem with the mix itself, so it is never a health issue: null when
 * both tracks sit on the same side, or when either side of the transition is not on vinyl.
 */
export function vinylTransitionNote(from: Track, to: Track): string | null {
  const fromKey = releaseKey(from);
  const toKey = releaseKey(to);
  if (fromKey === null || toKey === null) return null;
  if (fromKey !== toKey) return 'Change record.';
  const a = from.vinyl?.side;
  const b = to.vinyl?.side;
  if (a && b && a !== b) return `Flip to side ${b}.`;
  return null;
}
