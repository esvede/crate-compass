import { isSampleTrack } from '../core/dig';
import type { Track } from '../core/types';

/** What the shared track list is filtered by. It lives in the workspace, so it survives a tab switch. */
export interface PickerFilter {
  search: string;
  showSamples: boolean;
}

export const EMPTY_PICKER_FILTER: PickerFilter = { search: '', showSamples: false };

export interface PickerList {
  /** The rows to draw, in library order. */
  listed: Track[];
  /** How many one-shots and samples sit in the library, listed or not. */
  samples: number;
}

/**
 * The rows of the track list on every tab: samples hide behind a count until asked for, and a
 * search matches the title or the artist, ignoring case.
 */
export function pickerList(tracks: readonly Track[], filter: PickerFilter): PickerList {
  const q = filter.search.trim().toLowerCase();
  const sampleIds = new Set<string>();
  for (const t of tracks) if (isSampleTrack(t)) sampleIds.add(t.id);
  const listed = tracks.filter((t) => {
    if (!filter.showSamples && sampleIds.has(t.id)) return false;
    if (q !== '' && !t.title.toLowerCase().includes(q) && !t.artist.toLowerCase().includes(q)) return false;
    return true;
  });
  return { listed, samples: sampleIds.size };
}

/** What a click on a row does, per tab. The row looks the same everywhere; this is the one difference. */
export type PickerMode = 'dig' | 'wheel' | 'set';

export const PICKER_VERB: Record<PickerMode, string> = {
  dig: 'click to dig',
  wheel: 'click to select',
  set: 'click to add',
};

/** The type a dragged row carries, so a drop target can tell a track from the list from a set row. */
export const TRACK_DRAG_TYPE = 'application/x-crate-compass-track';
