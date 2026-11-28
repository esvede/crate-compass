/** One canonical key form. Notations are only rendering. */
export interface KeyCode {
  /** Pitch class of the tonic: 0 = C, 1 = C#, ... 11 = B. */
  tonic: number;
  mode: 'major' | 'minor';
}

export type SourceFormat = 'rekordbox-xml' | 'traktor-nml' | 'virtualdj-xml' | 'csv' | 'discogs-csv' | 'm3u' | 'demo';

export type TrackFlag =
  | 'missing-key'
  | 'missing-bpm'
  | 'unreadable-key'
  | 'ambiguous-key'
  | 'bpm-maybe-half'
  | 'bpm-maybe-double'
  | 'duplicate'
  | 'manual-entry';

/** A vinyl record. Several tracks can share one: that is what `vinyl.releaseId` on a track points to. */
export type VinylFormat = 'LP' | '12"' | '7"';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  bpm?: number;
  key?: KeyCode;
  /** 1 (calm) to 10 (peak). */
  energy?: number;
  /** 0 to 5 stars. */
  rating?: number;
  durationSec?: number;
  /** Record label, mostly for vinyl collections. */
  label?: string;
  catalogNumber?: string;
  year?: number;
  source: { format: SourceFormat; path?: string; discogsId?: string };
  /** `record` is the name the DJ gave this record: it never overwrites the album from the file. */
  vinyl?: { side?: string; position?: string; rpm?: 33 | 45 | 78; format?: VinylFormat; releaseId?: string; record?: string };
  tags: string[];
  flags: TrackFlag[];
}

export interface UnreadableRow {
  /** 1-based row, line or entry number in the source file. */
  row: number;
  reason: string;
}

export interface ImportReport {
  format: SourceFormat;
  total: number;
  withoutKey: number;
  withoutBpm: number;
  /** Rows whose key text was present but could not be understood. */
  unreadableKeys: number;
  /** Rows with a key text that could be a bare "M" for major or an upper-cased minor marker. */
  ambiguousKeys: number;
  likelyHalfBpm: string[];
  likelyDoubleBpm: string[];
  /** Groups of track ids that look like the same track. */
  duplicates: string[][];
  unreadableRows: UnreadableRow[];
}

export interface Library {
  id: string;
  name: string;
  importedAt: string;
  tracks: Track[];
  report: ImportReport;
}

export interface SetItem {
  trackId: string;
  pitchPercent?: number;
}

export interface DjSet {
  id: string;
  name: string;
  items: SetItem[];
}
