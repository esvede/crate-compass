import { keyId } from '../core/wheel';
import type { Track, TrackFlag } from '../core/types';

/** All filters for the library view. A field is absent when the filter is not set. */
export interface LibraryFilters {
  search: string;
  bpmMin?: number | undefined;
  bpmMax?: number | undefined;
  keyId?: string | undefined;
  energyMin?: number | undefined;
  energyMax?: number | undefined;
  genre?: string | undefined;
  ratingMin?: number | undefined;
  /** Substring match against any of the track's tags. There is no playlist entity yet (that is a
   * phase 3 idea); tags are the closest existing grouping, so this filter reads them as playlists. */
  tag?: string | undefined;
  /** A track matches when it carries any one of these flags (empty: no flag filter). */
  flags: TrackFlag[];
}

export const EMPTY_FILTERS: LibraryFilters = { search: '', flags: [] };

export function isDefaultFilters(filters: LibraryFilters): boolean {
  return (
    filters.search === '' &&
    filters.flags.length === 0 &&
    filters.bpmMin === undefined &&
    filters.bpmMax === undefined &&
    filters.keyId === undefined &&
    filters.energyMin === undefined &&
    filters.energyMax === undefined &&
    filters.genre === undefined &&
    filters.ratingMin === undefined &&
    (filters.tag ?? '') === ''
  );
}

export function matchesFilters(track: Track, filters: LibraryFilters): boolean {
  if (filters.search !== '') {
    const q = filters.search.toLowerCase();
    if (!track.title.toLowerCase().includes(q) && !track.artist.toLowerCase().includes(q)) return false;
  }
  if (filters.bpmMin !== undefined && (track.bpm === undefined || track.bpm < filters.bpmMin)) return false;
  if (filters.bpmMax !== undefined && (track.bpm === undefined || track.bpm > filters.bpmMax)) return false;
  if (filters.keyId !== undefined && (!track.key || keyId(track.key) !== filters.keyId)) return false;
  if (filters.energyMin !== undefined && (track.energy === undefined || track.energy < filters.energyMin)) return false;
  if (filters.energyMax !== undefined && (track.energy === undefined || track.energy > filters.energyMax)) return false;
  if (filters.genre !== undefined && (track.genre ?? '') !== filters.genre) return false;
  if (filters.ratingMin !== undefined && (track.rating === undefined || track.rating < filters.ratingMin)) return false;
  if (filters.tag !== undefined && filters.tag !== '') {
    const q = filters.tag.toLowerCase();
    if (!track.tags.some((t) => t.toLowerCase().includes(q))) return false;
  }
  if (filters.flags.length > 0 && !filters.flags.some((f) => track.flags.includes(f))) return false;
  return true;
}

export function filterTracks(tracks: readonly Track[], filters: LibraryFilters): Track[] {
  return tracks.filter((t) => matchesFilters(t, filters));
}
